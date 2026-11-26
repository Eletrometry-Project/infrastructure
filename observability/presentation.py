"""Configuração das cinco telas operacionais. Os UIDs continuam aceitando links existentes."""
import copy
from build_dashboard import override, panel
import dashboard_sql as sql

def layout(d):
    panels = {p['id']: p for p in d['panels'] if p['type'] != 'text'}
    uid = d['uid']
    def move(i, x, y, w, h):
        panels[i]['gridPos'] = dict(x=x, y=y, w=w, h=h)
    def titles(names):
        for i, name in names.items():
            panels[i]['title'] = name
    def source(i, raw):
        panels[i]['targets'][0]['rawSql'] = raw
    if uid in ('eletrometry-visao-geral', 'eletrometry-gestor'):
        for p in panels.values():
            p['gridPos']['y'] -= 3
    if uid == 'eletrometry-visao-geral':
        titles({1:'Cabines com leitura acima do limite', 2:'Cabines na faixa crítica',
                3:'Cabines sem leitura recente', 4:'Confirmações críticas no período',
                5:'Prioridade de atendimento por cabine', 6:'Últimas confirmações por regra e fase'})
        override(panels[5], 'Situacao', displayName='Última leitura')
        override(panels[5], 'Proximo_passo', displayName='Próxima ação')
        for i in (1,2,3,4):
            p=panels[i]; color=p['fieldConfig']['defaults']['color']['fixedColor']
            p['fieldConfig']['defaults'].update(color={'mode':'thresholds'},thresholds={'mode':'absolute','steps':[{'value':None,'color':'text'},{'value':1,'color':'orange' if i==3 else color}]})
        for f in ['pct_ocorrencias','pct_reincidencia']:
            for p in panels.values():
                if p['id'] in (24,25): override(p,f,noValue='Sem medições')
    elif uid == 'eletrometry-gestor':
        titles({1:'Confirmações críticas no período',2:'Condição observada da planta',
                3:'Tempo de exposição confirmado · horas-cabine',5:'Confirmações por grandeza e nível',
                6:'Cabines com mais confirmações',7:'Exposição confirmada por cabine',
                8:'Prioridades da planta · abrir histórico'})
        from build_management import simple_overview
        priorities = next(p for p in simple_overview()['panels'] if p['id']==5)
        source(8,priorities['targets'][0]['rawSql'])
        panels[8]['fieldConfig']=copy.deepcopy(priorities['fieldConfig'])
        for ov in panels[8]['fieldConfig']['overrides']:
            for prop in ov['properties']:
                if prop['id']=='links':
                    prop['value']=[{'title':'Histórico','url':'/d/eletrometry-historico?var-cabine=${__value.raw}&${__url_time_range}'}]
        override(panels[8],'Proximo_passo',displayName='Próxima ação')
        override(panels[8],'Situacao',displayName='Última leitura')
        move(8,0,4,24,8)
        for i in (5,6,7): move(i,(i-5)*8,12,8,8)
    elif uid in ('eletrometry-cabines','eletrometry-historico'):
        detail = uid == 'eletrometry-cabines'
        # One unit per chart so a tenth of a degree cannot resemble a large current change.
        first = panels[6]
        for id_,kind,prefix,unit in [(6,'Corrente','Corr','amp'),(36,'Temperatura','Temp','celsius')]:
            chart=copy.deepcopy(first)
            field_sql=', '.join(f"AVG(CASE WHEN qualidade_{c}='ok' THEN fase_{c} END) `Fase {label}`" for c,label in zip('abc','RST'))
            chart.update(id=id_, title=kind+' por fase')
            query=f"SELECT $__timeGroupAlias(coletado_em,'$__interval',NULL), {field_sql} FROM leituras WHERE {sql.CF} AND tipo='{kind.lower()}' AND $__timeFilter(coletado_em) GROUP BY 1 ORDER BY 1"
            chart['targets'][0]['rawSql']=query
            chart['fieldConfig']['defaults'].update(unit=unit)
            chart['fieldConfig']['overrides']=[]
            for label,color in zip('RST',['#478EDA','#E5A846','#A386D2']):
                override(chart,'Fase '+label,color={'mode':'fixed','fixedColor':color})
            panels[id_]=chart
        if detail:
            titles({1:'Faixa da última leitura',2:'Temperatura máxima entre fases',3:'Corrente máxima entre fases',
                    4:'Tempo acima da referência técnica · ${metrica:text}',
                    13:'Diferença para a referência · ${metrica:text}',14:'Tempo acima da referência crítica · ${metrica:text}',
                    5:'Margem para a referência de 90 °C',17:'Faixa instantânea do sensor'})
            for i in (2,3):
                panels[i]['fieldConfig']['defaults']['color']={'mode':'fixed','fixedColor':'blue'}
                panels[i]['fieldConfig']['defaults'].pop('thresholds',None)
            for p in panels.values():
                if p['gridPos']['y']>=18:p['gridPos']['y']+=4
            move(6,0,7,8,9);move(36,8,7,8,9);move(8,16,7,8,9);move(9,0,16,24,4)
        else:
            titles({1:'Confirmações por regra e fase',7:'Confirmações por hora',8:'Quando cada regra foi confirmada'})
            from build_dashboard import metric
            panels[35]=metric(35,'Dias com medições válidas','dias_observados',(0,0,6,4),'short',0)
            for x,id_ in enumerate([1,2,3,4]):
                move(id_,6+x*4,0,4 if x<3 else 6,4)
            move(6,0,4,12,8);move(36,12,4,12,8);move(8,0,12,24,8);move(7,0,20,24,7)
            q=panels[8]['targets'][0]['rawSql'].replace('Confirmado,tipo Tipo','Confirmado,regra Regra,tipo Tipo')
            source(8,q)
    elif uid=='eletrometry-tendencias':
        titles({5:'Grandeza com mais confirmações',7:'Cobertura para projetar',8:'Confirmações mensais',9:'Corrente média mensal'})
        for i in (1,2):
            override(panels[i],'Variacao_percentual',displayName='Variação sobre o período anterior',noValue='Sem base anterior')
        panels[7]['targets'][0]['rawSql']=panels[7]['targets'][0]['rawSql'].replace("ELSE 'Histórico insuficiente'", "ELSE CONCAT((SELECT COUNT(*) FROM history WHERE dias>=20), '/3 meses com 20 dias')")
    if uid in ('eletrometry-visao-geral','eletrometry-gestor'):
        priority=panels[5 if uid=='eletrometry-visao-geral' else 8]
        priority['transformations']=[{'id':'filterFieldsByName','options':{'include':{'names':['Cabine','Situacao','Proximo_passo','Temperatura','Corrente']}}}]
    for p in panels.values():
        for ov in p.get('fieldConfig',{}).get('overrides',[]):
            for prop in ov.get('properties',[]):
                if prop['id']=='mappings':
                    for mapping in prop['value']:
                        opts=mapping.get('options',{})
                        if '-1' in opts: opts['-2']={'text':'Cobertura parcial de regras','color':'gray'}
    if uid in ('eletrometry-cabines','eletrometry-visao-geral'):
        d['refresh']='30s'
    d['panels']=list(panels.values())
    d['description']='Regras ELT '+sql.active_policy.revision+' · confirmações independentes por regra e fase.'
    return d
