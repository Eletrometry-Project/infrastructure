"""Agente da EC2. Somente a chave reservada e sua versão compilada podem ser promovidas."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from transpiler.compiler import VERSION, MAX_BYTES, compile_source
from transpiler.lambda_handler import REGISTRY
from observability import install_dashboards as grafana

KEY = 'entrada/grafana/operacao.elt'
FILES = ('visao-geral','eletrometry','gestor','historico','tendencias')
STATE = Path('/var/lib/eletrometry-observability/elt')
DEST = grafana.DEST
LEVELS = ('ATENCAO','MODERADO','CRITICO')


def check_policy(source):
    result = compile_source(source,REGISTRY)
    groups = {}
    for rule in result['ast']:
        if rule['phase']!='QUALQUER' or rule['operator']!='>=':
            raise ValueError('Publicacao exige FASE QUALQUER e >= para cada faixa.')
        limits = groups.setdefault((rule['cabin'],rule['metric']),{})
        if rule['severity'] in limits:
            raise ValueError('Faixa repetida na mesma cabine e grandeza.')
        limits[rule['severity']] = float(rule['threshold'])
    for c in REGISTRY:
        for metric in ('TEMPERATURA','CORRENTE'):
            limits = groups.get((c,metric),{})
            if set(limits)!=set(LEVELS) or not limits['ATENCAO']<limits['MODERADO']<limits['CRITICO']:
                raise ValueError(f'{c} {metric}: informe as tres faixas em ordem crescente.')
    return result


def verify(source, manifest, version):
    expected = check_policy(source)
    if (manifest.get('source_key')!=KEY or manifest.get('source_version')!=version
        or manifest.get('status')!='compiled' or any(manifest.get(k)!=v for k,v in expected.items())):
        raise ValueError('Manifesto divergente. Confira versao da Lambda e cadastro.')
    return expected


def render(source):
    # Run in a fresh interpreter to reset the policy cache; never execute S3 SQL.
    (ROOT/'transpiler/operacao.elt').write_text(source,encoding='utf8')
    for script in ('build_dashboard.py','build_management.py'):
        subprocess.run([sys.executable,str(ROOT/'observability'/script)],check=True,cwd=ROOT)
    return {name+'.json':(ROOT/'observability/dashboards'/(name+'.json')).read_bytes() for name in FILES}


def atomic(path,data):
    tmp=path.with_suffix('.new')
    tmp.write_bytes(data)
    tmp.chmod(0o644)
    tmp.replace(path)


def publish(files, still_current):
    docs=[json.loads(data) for data in files.values()]
    grafana.check_queries(docs)
    if not still_current():
        raise RuntimeError('Outra versao foi enviada durante a validacao.')
    previous={name:(DEST/name).read_bytes() for name in files}
    backup=STATE/'anterior'
    backup.mkdir(exist_ok=True)
    for name,data in previous.items():
        atomic(backup/name,data)
    try:
        for name,data in files.items():
            atomic(DEST/name,data)
        for _ in range(31):
            if all(grafana.contains_config(grafana.api('/api/dashboards/uid/'+d['uid'])['dashboard']['panels'],d['panels']) for d in docs):
                if not still_current():
                    raise RuntimeError('Politica substituida durante a publicacao.')
                return
            time.sleep(3)
        raise RuntimeError('Grafana nao confirmou 5/5 em 90s.')
    except BaseException:
        for name,data in previous.items():
            atomic(DEST/name,data)
        raise


def sync(s3,bucket,force=False):
    def head():
        return s3.head_object(Bucket=bucket,Key=KEY)
    h=head()
    version=h.get('VersionId')
    if not version or version=='null' or h['ContentLength']>MAX_BYTES:
        raise ValueError('Versao ausente ou arquivo maior que 64 KiB.')
    STATE.mkdir(mode=0o700,parents=True,exist_ok=True)
    saved=STATE/'current'
    if not force and saved.exists() and saved.read_text()==version and all((DEST/(name+'.json')).is_file() for name in FILES):
        return
    def read(key,limit,**args):
        response=s3.get_object(Bucket=bucket,Key=key,**args)
        stream=response['Body']
        try:
            data=stream.read(limit+1)
        finally:
            stream.close()
        if len(data)>limit: raise ValueError('Objeto excede limite.')
        return data
    source=read(KEY,MAX_BYTES,VersionId=version).decode('utf-8-sig')
    check_policy(source)
    job=hashlib.sha256(json.dumps([bucket,KEY,version,VERSION,REGISTRY],ensure_ascii=True).encode()).hexdigest()
    for attempt in range(31 if force else 1):
        try:
            manifest=json.loads(read(f'saida/{job}/compilacao.json',4*1024*1024))
            break
        except Exception as exc:
            if getattr(exc,'response',{}).get('Error',{}).get('Code') not in ('NoSuchKey','404'): raise
            if not force or attempt==30: raise RuntimeError('Aguardando manifesto da Lambda: '+job) from exc
            time.sleep(3)
    verify(source,manifest,version)
    files=render(source)
    publish(files,lambda:head().get('VersionId')==version)
    atomic(saved,version.encode())
    print('5/5 confirmadas. ELT',hashlib.sha256(source.encode()).hexdigest()[:12],flush=True)


if __name__=='__main__':
    import boto3, fcntl
    cfg=json.loads((ROOT/'config.json').read_text())
    with open('/run/eletrometry-elt.lock','w') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        sync(boto3.client('s3',region_name=cfg['region']),cfg['bucket_name'],'--force' in sys.argv)
