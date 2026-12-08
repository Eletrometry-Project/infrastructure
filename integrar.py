"""Publicar a integração S3/Lambda/Grafana na infraestrutura existente, sem apply."""
from pathlib import Path
import argparse
import base64
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import time
import uuid

from observability.publish_policy import KEY, check_policy

ROOT=Path(__file__).resolve().parent
ASSETS=['transpiler/'+name for name in ('__init__.py','compiler.py','cabines.json','lambda_handler.py')]
ASSETS+=['observability/'+name for name in ('active_policy.py','analysis_rules.json','dashboard_sql.py',
    'build_dashboard.py','build_management.py','presentation.py','signals.py','install_dashboards.py',
    'publish_policy.py','elt.service','elt.timer')]


def package(cfg):
    buf=io.BytesIO()
    with tarfile.open(fileobj=buf,mode='w:gz') as tar:
        for name in ASSETS+['config.json']:
            if name=='config.json':
                data=json.dumps({k:cfg[k] for k in ('bucket_name','region')}).encode()
            else:
                data=(ROOT/name).read_bytes().replace(b'\r\n',b'\n')
            entry=tarfile.TarInfo(name)
            entry.size=len(data)
            tar.addfile(entry,io.BytesIO(data))
    return buf.getvalue()


def cli(*args):
    p=subprocess.run(args,cwd=ROOT,encoding='utf8',capture_output=True)
    if p.returncode:
        raise RuntimeError(p.stderr.strip() or 'Falha: '+' '.join(args[:2]))
    return json.loads(p.stdout or '{}')


class Lab:
    def __init__(self):
        self.cfg=cli('terraform','-chdir=infra','output','-json','transpiler')
        lab=cli('terraform','-chdir=infra','output','-json','lab')
        self.consumer=lab['consumer_instance_id']
        self.node=lab['observability_instance_id']
        self.url=lab['grafana_url']
        self.bucket=self.cfg['bucket_name']
        if self.aws('sts','get-caller-identity')['Account']!=self.cfg['account_id'] or lab['account_id']!=self.cfg['account_id']:
            raise RuntimeError('A conta AWS nao corresponde ao Terraform.')
        if self.aws('s3api','get-bucket-versioning','--bucket',self.bucket).get('Status')!='Enabled':
            raise RuntimeError('Verifique o versionamento do bucket.')

    def aws(self,*args):
        return cli('aws',*args,'--profile',self.cfg.get('profile') or 'default','--region',self.cfg['region'],'--no-cli-pager','--output','json')

    def ssm(self,cmd):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'command.json'
            path.write_text(json.dumps(dict(commands=['set -eu\n'+cmd],executionTimeout=['1800'])),encoding='utf8')
            cid=self.aws('ssm','send-command','--instance-ids',self.node,'--document-name','AWS-RunShellScript',
                         '--parameters','file://'+str(path))['Command']['CommandId']
        print('SSM',cid,flush=True)
        for i in range(930):
            time.sleep(2)
            try:
                r=self.aws('ssm','get-command-invocation','--command-id',cid,'--instance-id',self.node)
            except RuntimeError as e:
                if 'InvocationDoesNotExist' in str(e): continue
                raise
            if r['Status'] in ('InProgress','Pending','Delayed','Cancelling'): continue
            print(r.get('StandardOutputContent','')[-450:],flush=True)
            if r['Status']!='Success':
                raise RuntimeError(r.get('StandardErrorContent','')[-900:] or r['Status'])
            return
        raise RuntimeError('Timeout SSM. Consulte o ID acima antes de repetir.')

    def simulator(self):
        # Replace just the CLI used by future runs. Existing services keep running.
        import gzip
        data=(ROOT/'deploy/lab_remote.py').read_bytes().replace(b'\r\n',b'\n')
        block=base64.b64encode(gzip.compress(data)).decode()
        original=self.node
        try:
            self.node=self.consumer
            self.ssm(f'''cd /opt/eletrometry
test -s lab_remote.py
temp=$(mktemp ./lab_remote.XXXXXXXX)
trap 'rm -f "$temp"' EXIT
echo '{block}' | base64 -d | gzip -d > "$temp"
echo "{hashlib.sha256(data).hexdigest()}  $temp" | sha256sum -c -
venv/bin/python "$temp" --help | grep -q -- --cabines
cp -p lab_remote.py lab_remote.py.antes-planta
chmod 644 "$temp"
mv "$temp" lab_remote.py
echo "Simulador da planta pronto."''')
        finally:
            self.node=original

    def install(self):
        archive=package(self.cfg)
        stage='/opt/elt-stage-'+uuid.uuid4().hex
        self.ssm(f'umask 077; mkdir {stage}')
        for start in range(0,len(archive),12000):
            block=base64.b64encode(archive[start:start+12000]).decode()
            self.ssm(f"umask 077; echo '{block}' | base64 -d >> {stage}/bundle.tgz")
        self.ssm(f"""cd {stage}
echo '{hashlib.sha256(archive).hexdigest()}  bundle.tgz' | sha256sum -c -
tar -xzf bundle.tgz
/usr/bin/python3 -c 'import boto3'
systemctl stop eletrometry-elt.timer 2>/dev/null || true
flock -w 1800 /run/eletrometry-elt.lock sh -ec '
 install -d -m 700 /opt/eletrometry-elt
 cp -r observability transpiler config.json /opt/eletrometry-elt/
 install -m644 observability/elt.service /etc/systemd/system/eletrometry-elt.service
 install -m644 observability/elt.timer /etc/systemd/system/eletrometry-elt.timer
 systemctl daemon-reload'
cd /
rm -rf {stage}""")

    def upload(self,path,initial):
        src=path.read_bytes().decode('utf-8-sig').replace('\r\n','\n')
        check_policy(src)
        if initial:
            objects=self.aws('s3api','list-objects-v2','--bucket',self.bucket,'--prefix',KEY,'--max-keys','1')
            if any(o['Key']==KEY for o in objects.get('Contents',[])):
                print('Politica existente preservada.')
                return
        with tempfile.TemporaryDirectory() as folder:
            tmp=Path(folder)/'operacao.elt'
            tmp.write_bytes(src.encode())
            result=self.aws('s3api','put-object','--bucket',self.bucket,'--key',KEY,'--body',str(tmp),
                            *(['--if-none-match','*'] if initial else []))
        print('Enviado',KEY,'versao',result['VersionId'],flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    modes=parser.add_mutually_exclusive_group()
    modes.add_argument('--publicar',type=Path)
    modes.add_argument('--restaurar',action='store_true')
    modes.add_argument('--pausar',action='store_true')
    modes.add_argument('--status',action='store_true')
    modes.add_argument('--demo',action='store_true',help='Tambem insere leituras sinteticas no MySQL do laboratorio')
    args=parser.parse_args()
    lab=Lab()
    if args.pausar:
        lab.ssm('systemctl disable --now eletrometry-elt.timer')
        return
    if args.status:
        lab.ssm('systemctl is-active eletrometry-elt.timer || true; journalctl -u eletrometry-elt.service -n 12 --no-pager')
        return
    initial=not args.publicar and not args.restaurar
    if initial:
        lab.simulator()
        lab.install()
    try:
        lab.upload(args.publicar or ROOT/'transpiler/operacao.elt',initial)
        lab.ssm('cd /opt/eletrometry-elt; /usr/bin/python3 observability/publish_policy.py --force')
    finally:
        if initial: lab.ssm('systemctl enable --now eletrometry-elt.timer')
    if args.demo:
        result=subprocess.run(['powershell.exe' if os.name=='nt' else 'pwsh','-NoProfile','-File',str(ROOT/'lab.ps1'),'historico-demo'],cwd=ROOT,stdout=subprocess.PIPE)
        output=result.stdout.decode('utf8','replace')
        print(output)
        result.check_returncode()
        match=re.search(r'DEMO_END_MS=(\d+)',output)
        if match:
            end=int(match[1])
            print('Comparacao fixa (abra e recarregue o mesmo link depois da troca):')
            print(f'{lab.url}/d/eletrometry-visao-geral?from={end-600000}&to={end}&theme=dark')
            print(f'{lab.url}/d/eletrometry-cabines?var-cabine=cabine-002&from={end-600000}&to={end}&theme=dark')
            print('Historico e tendencia:')
            print(f'{lab.url}/d/eletrometry-tendencias?var-cabine=cabine-002&from=now-120d&to=now&theme=dark')
    print(lab.url+'/d/eletrometry-visao-geral?from=now-1h&to=now&theme=dark')
    print('Publicacao automatica: s3://'+lab.bucket+'/'+KEY)


if __name__=='__main__':
    try: main()
    except Exception as e: sys.exit(str(e))
