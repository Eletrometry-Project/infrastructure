from pathlib import Path
from subprocess import CompletedProcess
from unittest import TestCase
from unittest.mock import Mock
import runpy

ensure = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'infra/modules/transpiler/create_bucket.py'))['ensure_bucket']
env = dict(ELT_BUCKET='dedicated', ELT_REGION='us-east-1', ELT_PROFILE='lab', ELT_OWNER='123456789012')

class LabBucketTests(TestCase):
    def run_with(self, status, error='', region='us-east-1'):
        runner = Mock(side_effect=[
            CompletedProcess([], 0, '{"Account":"123456789012"}'),
            CompletedProcess([], status, '', error),
            CompletedProcess([], 0), CompletedProcess([], 0)])
        ensure(dict(env, ELT_REGION=region), runner)
        return [call.args[0] for call in runner.call_args_list]

    def test_owned_bucket_is_reused(self):
        self.assertEqual(len(self.run_with(0)), 2)

    def test_denied_is_not_treated_as_missing(self):
        with self.assertRaisesRegex(RuntimeError, '403'):
            self.run_with(1, '(403) Forbidden')

    def test_create_only_missing_and_verify_owner(self):
        for region in ('us-east-1', 'us-west-2'):
            calls = self.run_with(1, '(404) Not Found', region)
            self.assertIn('create-bucket', calls[2])
            self.assertEqual('--create-bucket-configuration' in calls[2], region != 'us-east-1')
            self.assertIn('--expected-bucket-owner', calls[3])
            self.assertFalse(any('lock' in arg.lower() for cmd in calls for arg in cmd))
