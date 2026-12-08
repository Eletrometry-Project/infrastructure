"""Read only the planned path. Never print state, parameter contents or secrets."""
import json
import re
import subprocess
import sys

def output(*cmd):
    return json.loads(subprocess.run(cmd,check=True,capture_output=True,encoding='utf8').stdout)

def main():
    plan=output('terraform','-chdir=infra','show','-json','integrado.tfplan')
    changes=[x['change'] for x in plan['resource_changes'] if x['address']=='aws_ssm_parameter.portal_reader']
    if not changes or changes[0]['actions']!=['create']:
        return
    path=changes[0]['after']['name']
    if not re.fullmatch('/eletrometry-[a-z0-9-]+/portal/reader',path):
        raise ValueError('Caminho inesperado do leitor do portal.')
    values=plan['variables']
    profile=values.get('aws_profile',{}).get('value') or 'default'
    flags=['--region',values['aws_region']['value'],'--profile',profile,'--no-cli-pager','--output','json']
    if output('aws','sts','get-caller-identity',*flags)['Account']!=values['aws_account_id']['value']:
        raise ValueError('Conta diferente do plano.')
    try:
        found=output('aws','ssm','get-parameter','--name',path,'--query','Parameter.{Name:Name,Type:Type}',*flags)
    except subprocess.CalledProcessError as exc:
        if 'ParameterNotFound' in exc.stderr: return
        raise RuntimeError('Nao foi possivel verificar o parametro SSM. Confira ssm:GetParameter.') from None
    if found!={'Name':path,'Type':'SecureString'}:
        raise ValueError('Tipo ou caminho inesperado. Revise o parametro SSM.')
    print(path)

if __name__=='__main__':
    try: main()
    except Exception as exc: sys.exit(str(exc))
