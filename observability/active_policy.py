"""Adapta as consultas ELT validadas ao intervalo de cada interface."""
import hashlib
import re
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
# Lambda validates the three source profiles. Replicate only the common profile
# for additional monitored assets, never changing the uploaded source.
inventory = json.loads(Path(__file__).with_name('analysis_rules.json').read_text(encoding='utf8'))
template = [r for r in policy['ast'] if r['cabin']=='cabine-001']
for cabin in inventory['cabines']:
    if cabin not in cabins:
        if not re.fullmatch(r'cabine-[0-9]{3}',cabin):
            raise ValueError('Identificador de cabine invalido')
        for rule in template:
            policy['ast'].append(dict(rule,cabin=cabin,name=rule['name'].replace('001',cabin[-3:])+' ['+cabin+']'))
cabins = list(inventory['cabines'])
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
    # Evaluate the compiled rules against one phase stream. A numeric rule ID
    # keeps names with different accents/case distinct under the MySQL collation.
    rules = []
    for i, r in enumerate(policy['ast']):
        name = r['name'].encode().hex()
        rules.append(f"""SELECT {i} rid, CONVERT(X'{name}' USING utf8mb4) regra,
        '{r['cabin']}' cabine, '{r['metric'].lower()}' grandeza, '{r['phase']}' fase_regra,
        '{r['operator']}' operador, {r['threshold']} limite, {r['gap']} lacuna,
        {r['duration']} duracao, '{r['severity']}' severidade""")
    rule_table = '\nUNION ALL\n'.join(rules)
    return f"""rule_defs AS ({rule_table}), rule_samples AS (
 SELECT r.rid,p.fase,p.coletado_em, MIN(CASE WHEN
 CASE r.operador WHEN '>=' THEN p.valor >= r.limite WHEN '>' THEN p.valor > r.limite
 WHEN '<=' THEN p.valor <= r.limite WHEN '<' THEN p.valor < r.limite
 WHEN '==' THEN p.valor = r.limite END THEN 1 ELSE 0 END) hit
 FROM phases p JOIN rule_defs r ON r.cabine=p.cabine_id AND r.grandeza=p.tipo
 AND (r.fase_regra='QUALQUER' OR r.fase_regra=p.fase)
 WHERE p.coletado_em >= {start} AND p.coletado_em < {end}
 GROUP BY r.rid,p.fase,p.coletado_em
), rule_prev AS (
 SELECT s.*, LAG(hit) OVER w prev_hit, LAG(coletado_em) OVER w prev_time
 FROM rule_samples s WINDOW w AS (PARTITION BY rid,fase ORDER BY coletado_em)
), rule_runs AS (
 SELECT s.*, SUM(CASE WHEN hit=1 AND (COALESCE(prev_hit,0)=0 OR
 TIMESTAMPDIFF(MICROSECOND,prev_time,coletado_em)>r.lacuna*1000000) THEN 1 ELSE 0 END)
 OVER (PARTITION BY s.rid,fase ORDER BY coletado_em ROWS UNBOUNDED PRECEDING) grp
 FROM rule_prev s JOIN rule_defs r USING(rid)
), rule_hits AS (
 SELECT s.*, MIN(coletado_em) OVER (PARTITION BY rid,fase,grp) started
 FROM rule_runs s WHERE hit=1
), event_groups AS (
 SELECT r.regra,r.cabine,r.grandeza,s.fase,r.severidade,MIN(coletado_em) inicio,
 MIN(CASE WHEN TIMESTAMPDIFF(MICROSECOND,started,coletado_em)>=r.duracao*1000000 THEN coletado_em END) confirmado_em,
 MAX(coletado_em) ultima_leitura,
 TIMESTAMPDIFF(MICROSECOND,MIN(coletado_em),MAX(coletado_em))/1000000 duracao_observada_s
 FROM rule_hits s JOIN rule_defs r USING(rid)
 GROUP BY r.rid,r.regra,r.cabine,r.grandeza,s.fase,r.severidade,s.grp
 HAVING confirmado_em IS NOT NULL
), confirmations AS (
 SELECT regra,cabine cabine_id,grandeza tipo,fase,
 CASE severidade WHEN 'CRITICO' THEN 3 WHEN 'MODERADO' THEN 2 ELSE 1 END severity,
 UNIX_TIMESTAMP(inicio) first_ts,UNIX_TIMESTAMP(confirmado_em) confirmed_ts,
 UNIX_TIMESTAMP(ultima_leitura) last_ts,
 CASE WHEN severidade='CRITICO' THEN duracao_observada_s ELSE 0 END critical_seconds,
 (SELECT MAX(CASE e.fase WHEN 'A' THEN t.fase_a WHEN 'B' THEN t.fase_b ELSE t.fase_c END)
  FROM leituras t WHERE t.cabine_id=e.cabine AND t.tipo=e.grandeza
  AND t.coletado_em BETWEEN e.inicio AND e.ultima_leitura) peak
 FROM event_groups e
), episode_edges AS (
 SELECT *,MAX(last_ts) OVER preceding_runs previous_end,
 MAX(CASE WHEN severity=3 THEN last_ts END) OVER preceding_runs previous_critical_end
 FROM confirmations
 WINDOW preceding_runs AS (PARTITION BY cabine_id,tipo,fase
 ORDER BY first_ts,last_ts,BINARY regra ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)
), episode_members AS (
 SELECT *,SUM(CASE WHEN previous_end IS NULL OR first_ts>previous_end THEN 1 ELSE 0 END)
 OVER (PARTITION BY cabine_id,tipo,fase ORDER BY first_ts,last_ts,BINARY regra ROWS UNBOUNDED PRECEDING) episode_id
 FROM episode_edges
), events AS (
 SELECT cabine_id,tipo,fase,MIN(first_ts) first_ts,MAX(last_ts) last_ts,
 MIN(confirmed_ts) confirmed_ts,MAX(severity) severity,MAX(peak) peak,
 SUM(CASE WHEN severity=3 THEN GREATEST(0,last_ts-GREATEST(first_ts,COALESCE(previous_critical_end,first_ts))) ELSE 0 END) critical_seconds
 FROM episode_members GROUP BY cabine_id,tipo,fase,episode_id
)"""


def limits(cabin, metric):
    found = {r['severity']:float(r['threshold']) for r in policy['ast']
             if r['metric']==metric and r['cabin']==cabin and r['phase']=='QUALQUER'}
    return [found[level] for level in levels]


def critical_sql(metric, column):
    cases = ' '.join(f"WHEN '{c}' THEN {limits(c,metric)[2]}" for c in cabins)
    return f"(CASE {column} {cases} END)"
