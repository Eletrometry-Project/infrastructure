"""Adapta as consultas ELT validadas ao intervalo de cada interface."""
import hashlib
import json
import sys
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from transpiler.compiler import compile_source

source = (ROOT / 'transpiler/operacao.elt').read_text(encoding='utf-8')
cabins = json.loads((ROOT / 'transpiler/cabines.json').read_text())
policy = compile_source(source, cabins)
revision = hashlib.sha256(source.encode()).hexdigest()[:12]
levels = {'ATENCAO': 1, 'MODERADO': 2, 'CRITICO': 3}


def instant_level():
    # Group equivalent conditions across cabins while preserving each rule's scope.
    groups = {}
    for rule in policy['ast']:
        key = (levels[rule['severity']], rule['metric'].lower(), rule['phase'],
               rule['operator'], rule['threshold'])
        groups.setdefault(key, []).append(rule['cabin'])
    cases = []
    domains = []
    for (level, metric, phase, op, limit), ids in sorted(groups.items(), reverse=True):
        inside = ','.join(repr(c) for c in sorted(set(ids)))
        domain = f"cabine_id IN ({inside}) AND tipo='{metric}'"
        if phase != 'QUALQUER':
            domain += f" AND fase='{phase}'"
        if domain not in domains:
            domains.append(domain)
        cases.append(f"WHEN {domain} AND valor {'=' if op == '==' else op} {limit} THEN {level}")
    return 'CASE WHEN valor IS NULL THEN NULL ' + ' '.join(cases) + ' WHEN (' + ') OR ('.join(domains) + ') THEN 0 ELSE -2 END'


@lru_cache
def event_ctes(start, end, scope):
    # Each nested SELECT is the compiler's query, including its duplicate-sample
    # handling, gap, duration and half-open window. Push cabin selection into the scan.
    branches = []
    for rule in policy['queries']:
        sql = rule['sql'].replace('%(start)s', start).replace('%(end)s', end)
        sql = sql.replace('FROM leituras\n WHERE', f'FROM leituras\n WHERE ({scope}) AND')
        branches.append('SELECT * FROM (' + sql + ') compiled_rule')
    return 'event_groups AS (\n' + '\nUNION ALL\n'.join(branches) + """
), events AS (
 SELECT regra,cabine cabine_id,grandeza tipo,fase,
 CASE severidade WHEN 'CRITICO' THEN 3 WHEN 'MODERADO' THEN 2 ELSE 1 END severity,
 UNIX_TIMESTAMP(inicio) first_ts,UNIX_TIMESTAMP(confirmado_em) confirmed_ts,
 UNIX_TIMESTAMP(ultima_leitura) last_ts,
 CASE WHEN severidade='CRITICO' THEN duracao_observada_s ELSE 0 END critical_seconds,
 (SELECT MAX(CASE e.fase WHEN 'A' THEN t.fase_a WHEN 'B' THEN t.fase_b ELSE t.fase_c END)
  FROM leituras t WHERE t.cabine_id=e.cabine AND t.tipo=e.grandeza
  AND t.coletado_em BETWEEN e.inicio AND e.ultima_leitura) peak
 FROM event_groups e
)"""
