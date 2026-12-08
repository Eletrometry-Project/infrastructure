"""Build a server-only query catalogue from the same provisioned data sources as Grafana."""
from pathlib import Path
import json
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'observability'))
from active_policy import revision, cabins, policy

def build():
    files = {'analista':'visao-geral','investigar':'eletrometry','gestor':'gestor',
             'historico':'historico','tendencias':'tendencias'}
    sources = {'analista':{'priority':5,'overview':4},
               'investigar':{'detail':1,'temperature':36,'current':6,'load':8},
               'gestor':{'plant':2,'hours':3,'priority':8,'byType':5,'ranking':6,'exposure':7},
               'historico':{'counts':1,'temperature':36,'current':6,'events':8,'hourly':7},
               'tendencias':{'amps':1,'temp':2,'exposure':3,'risk':5,'plantTemp':6,'availability':4,'coverage':7,
                             'alerts':8,'current':9,'forecast':10,'probability':11}}
    queries={}
    for view, names in sources.items():
        dash=json.loads((ROOT / 'observability/dashboards' / (files[view]+'.json')).read_text())
        panels={p['id']:p for p in dash['panels']}
        queries[view]={key:panels[pid]['targets'][0]['rawSql'] for key,pid in names.items()}
    queries['historico']['hours']=queries['tendencias']['exposure']
    from dashboard_sql import base, CF, START, END
    from build_management import monthly
    queries['tendencias']['evidence']=base(CF)+f"""
 SELECT tipo Tipo,COUNT(*) Confirmacoes,COUNT(DISTINCT DATE(FROM_UNIXTIME(confirmed_ts))) Dias_alerta
 FROM events WHERE confirmed_ts>=UNIX_TIMESTAMP({START}) AND confirmed_ts<UNIX_TIMESTAMP({END})
 GROUP BY tipo ORDER BY Confirmacoes DESC,tipo"""
    queries['tendencias']['months']=monthly()+"SELECT mes Mes,dias Dias,a Atencao,m Moderado,c Critico FROM history ORDER BY mes"
    capacities=json.loads((ROOT/'observability/analysis_rules.json').read_text())['cabines']
    data={'capacities':capacities,'revision':revision,'cabins':cabins,'rules':policy['ast'],'queries':queries}
    (ROOT/'portal-react/queries.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
if __name__=='__main__':
    build()
