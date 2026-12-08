"""Create this state's dedicated S3 bucket without reading optional Object Lock metadata."""
import json
import os
import re
import subprocess


def ensure_bucket(env, run=subprocess.run):
    bucket, region, owner = (env[key] for key in ('ELT_BUCKET', 'ELT_REGION', 'ELT_OWNER'))
    base = ['aws', '--region', region, '--no-cli-pager', '--output', 'json']
    if env.get('ELT_PROFILE'):
        base.extend(['--profile', env['ELT_PROFILE']])
    def call(*args, **kwargs):
        return run(base + list(args), text=True, **kwargs)

    account = json.loads(call('sts', 'get-caller-identity', capture_output=True, check=True).stdout)['Account']
    if account != owner:
        raise RuntimeError('O perfil AWS CLI pertence a outra conta.')
    probe = call('s3api', 'head-bucket', '--bucket', bucket, '--expected-bucket-owner', owner, capture_output=True)
    if probe.returncode == 0:
        return
    if not re.search(r'\((404|NoSuchBucket|NotFound)\)', probe.stderr):
        raise RuntimeError(probe.stderr.strip())
    args = ['s3api', 'create-bucket', '--bucket', bucket]
    if region != 'us-east-1':
        args.extend(['--create-bucket-configuration', 'LocationConstraint=' + region])
    call(*args, check=True)
    call('s3api', 'wait', 'bucket-exists', '--bucket', bucket, '--expected-bucket-owner', owner, check=True)


if __name__ == '__main__':
    ensure_bucket(os.environ)
