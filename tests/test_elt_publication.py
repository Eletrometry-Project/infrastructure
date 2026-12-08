import io
import json
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

import integrar
from observability import publish_policy as agent
from scripts.historico_demo import readings
from transpiler.lambda_handler import process_record

ROOT=integrar.ROOT
BASE=(ROOT/'transpiler/operacao.elt').read_text(encoding='utf8')
DEMO=(ROOT/'transpiler/examples/grafana-85.elt').read_text(encoding='utf8')


class Bucket:
    def __init__(self,source):
        self.data={agent.KEY:source.encode()}
        self.version='test-v1'
    def head_object(self,**kw):
        return dict(VersionId=self.version,ContentLength=len(self.data[kw['Key']]))
    def get_object(self,Key,**kw):
        return dict(Body=io.BytesIO(self.data[Key]))
    def put_object(self,Key,Body,**kw):
        self.data[Key]=Body
    def invoke(self):
        return process_record(self,{'eventName':'ObjectCreated:Put','s3':{'bucket':{'name':'lab'},
            'object':{'key':agent.KEY,'versionId':self.version}}})


class Publication(unittest.TestCase):
    def test_manifest_and_protection(self):
        s3=Bucket(BASE)
        result=s3.invoke()
        m=json.loads(s3.data[result['key']])
        agent.verify(BASE,m,s3.version)
        with self.assertRaises(ValueError): agent.verify(BASE,m,'outdated')
        m['queries'][0]['sql']='SELECT 123'
        with self.assertRaises(ValueError): agent.verify(BASE,m,s3.version)
        for bad in [BASE.split('FIM')[0]+'FIM',BASE.replace('90 C','60 C'),BASE.replace('70 C','70 A')]:
            with self.assertRaises(ValueError): agent.check_policy(bad)

    def test_lambda_to_all_five_and_threshold(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            archive=integrar.package({'bucket_name':'lab','region':'us-east-1'})
            with tarfile.open(fileobj=io.BytesIO(archive)) as tar: tar.extractall(root,filter='data')
            with patch.object(agent,'ROOT',root),patch.object(agent,'STATE',root/'state'),patch.object(agent,'publish') as publish:
                for source,expected in [(BASE,2),(DEMO,3)]:
                    s3=Bucket(source)
                    s3.invoke()
                    agent.sync(s3,'lab',True)
                    files=publish.call_args.args[0]
                    self.assertEqual(len(files),5)
                    for name,body in files.items():
                        doc=json.loads(body)
                        self.assertIn('ELT',doc['panels'][0]['title'])
                        for panel in doc['panels']:
                            for target in panel.get('targets',[]):
                                if 'rawSql' in target:
                                    agent.grafana.substitute(target['rawSql'],1000000,1100000)
                    sql=subprocess.check_output([sys.executable,'-c','from build_management import current_cte; print(current_cte())'],
                        cwd=root/'observability',text=True)
                    sql=sql.replace('FROM_UNIXTIME(${__from}/1000.0)','0').replace('LEAST(FROM_UNIXTIME(${__to}/1000.0), UTC_TIMESTAMP(3))','100')
                    db=sqlite3.connect(':memory:')
                    db.create_function('UNIX_TIMESTAMP',1,float)
                    db.execute('CREATE TABLE leituras(event_id, cabine_id, tipo, coletado_em, fase_a, fase_b, fase_c, qualidade_a, qualidade_b, qualidade_c)')
                    for metric,v in [('corrente',330),('temperatura',87)]:
                        db.execute("INSERT INTO leituras VALUES(1,'cabine-002',?,99,?,?,?,'ok','ok','ok')",(metric,v,v,v))
                    self.assertEqual(db.execute(sql+"SELECT estado FROM current_state WHERE cabine_id='cabine-002'").fetchone()[0],expected)
                    for metric,v in [('corrente',310),('temperatura',95)]:
                        db.execute("INSERT INTO leituras VALUES(2,'cabine-012',?,99,?,?,?,'ok','ok','ok')",(metric,v,v,v))
                    result=dict(db.execute(sql+"SELECT cabine_id,estado FROM current_state"))
                    self.assertEqual(len(result),12)
                    self.assertEqual(result['cabine-012'],3)
                    db.close()
                    before=publish.call_count
                    with patch.object(agent,'DEST',root/'observability/dashboards'):
                        agent.sync(s3,'lab')
                    self.assertEqual(before,publish.call_count)

    def test_rollback_and_stale(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            files={f+'.json':json.dumps({'uid':f,'panels':[]}).encode() for f in agent.FILES}
            for name in files: (folder/name).write_bytes(b'previous')
            with patch.object(agent,'STATE',folder),patch.object(agent,'DEST',folder),patch.object(agent.grafana,'check_queries'),patch.object(agent.grafana,'api',side_effect=RuntimeError('offline')):
                for current in [False,True]:
                    with self.assertRaises(RuntimeError): agent.publish(files,lambda:current)
                    self.assertTrue(all((folder/f).read_bytes()==b'previous' for f in files))

    def test_demo(self):
        now=datetime(2026,12,8,15,0,0)
        rows=list(readings(now))
        self.assertEqual(len(rows),37944)
        self.assertEqual(len(set(r[0] for r in rows)),len(rows))
        for cabin in [f'cabine-{i:03}' for i in range(1,13)]:
            dates={r[4].date() for r in rows if r[2]==cabin and now-timedelta(days=120)<r[4]<=now}
            self.assertGreaterEqual(len(dates),119)
        self.assertEqual([r[7] for r in rows if r[2]=='cabine-002' and r[3]=='temperatura' and r[4]==now],[87])
