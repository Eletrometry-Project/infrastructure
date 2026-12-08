"""Cores redundantes com os rótulos. Fases não codificam severidade."""
from build_dashboard import override
import active_policy as active

def fixed(color):
    return {'mode':'fixed','fixedColor':color}

def mappings(pairs):
    return [{'type':'value','options':{k:{'text':k,'color':v} for k,v in pairs.items()}}]

def signals(d):
    uid=d['uid'].removeprefix('eletrometry-')
    d['tags'].append('elt-'+active.revision)
    d['time']={'from':'now-120d','to':'now'} if uid=='tendencias' else d['time']
    status={'Normal':'green','Atenção':'yellow','Moderado':'orange','Crítico':'red',
            'Sem dados recentes':'gray','Dados incompletos':'gray','Cobertura parcial de regras':'gray',
            'Sem registro operacional':'gray','Sem registro de operação':'gray','Baseline disponível':'green'}
    counts={'visao-geral':{1:'yellow',2:'red',3:'orange',4:'red',24:'yellow',25:'orange'},
            'historico':{1:'blue',2:'red',3:'orange',4:'yellow'},
            'gestor':{1:'red',3:'orange'},'tendencias':{3:'orange'},'cabines':{4:'yellow',14:'red'}}
    for p in d['panels']:
        i=p['id']
        cfg=p['fieldConfig']['defaults']
        if (uid,i) in [('gestor',9),('gestor',10),('tendencias',4)]:
            p['description']='Cenário didático apenas para dias com dados demo-historico-v1. Todas as cabines da amostra estão cadastradas como ativas. Uma hora de parada a cada sete dias por cabine, em turnos de 24 h. Sem medição de disponibilidade real.'
        if p['type']=='stat':
            p['options']['colorMode']='value'
            if cfg.get('color',{}).get('fixedColor')=='text':
                cfg['color']=fixed('blue')
            if uid in ('gestor','tendencias'):
                cfg['mappings']=mappings(status)
            if uid=='tendencias' and i==7: cfg['color']=fixed('gray')
            if i in counts[uid]:
                color=counts[uid][i]
                cfg.update(color={'mode':'thresholds'},thresholds={'mode':'absolute','steps':[
                   {'value':None,'color':'blue'},{'value':0.000001,'color':color}]})
            if (uid,i) in [('gestor',2),('cabines',1),('cabines',17)]:
                p['options']['colorMode']='background'
            if uid=='cabines' and i==5:
                p['title']='Margem até o crítico ELT · °C'
                cfg.update(color={'mode':'thresholds'},thresholds={'mode':'absolute','steps':[
                    {'value':None,'color':'red'},{'value':0.000001,'color':'blue'}]})
            if uid=='cabines' and i==14: p['title']='Tempo na faixa crítica ELT · ${metrica:text}'
        if p['type']=='table':
            field={('visao-geral',5):'Situacao',('gestor',8):'Situacao',
                   ('historico',8):'Nivel',('visao-geral',6):'Nível'}.get((uid,i))
            if field=='Situacao':
                p['options']['cellHeight']='sm'
                p['options']['enablePagination']=True
                override(p,'Setor',**{'custom.width':128})
            if field:
                override(p,field,mappings=mappings(status),**{'custom.cellOptions':{'type':'color-background'}})
            if uid=='tendencias':
                override(p,'Probabilidade_percentual',unit='percent',min=0,max=100,
                         color=fixed('purple'),**{'custom.cellOptions':{'type':'gauge'}})
        if p['type']=='barchart':
            cfg['color']=fixed('orange' if i==7 else 'blue')
            for col,color in [('Atencao','yellow'),('Moderado','orange'),('Critico','red')]:
                override(p,col,color=fixed(color))
        if uid=='tendencias' and p['type']=='timeseries':
            override(p,'Historico',color=fixed('blue'))
            override(p,'Projecao',color=fixed('purple'))
        if uid=='cabines' and i in [2,3]:
            metric='TEMPERATURA' if i==2 else 'CORRENTE'
            bands={tuple(active.limits(c,metric)) for c in active.cabins}
            if len(bands)==1:
                from build_dashboard import thresholds
                cfg.update(color={'mode':'thresholds'},thresholds=thresholds(list(bands.pop())))
            else:
                cfg['color']=fixed('blue')
                cfg.pop('thresholds',None)
    # Eagerly visible policy, even when there is no telemetry for this interval.
    for p in d['panels']: p['gridPos']['y']+=3
    from build_dashboard import panel
    strip=panel(901,'ELT · '+active.revision+'   |   Atenção  /  Moderado  /  Crítico','table',(0,0,24,3))
    rows=[]
    for cabin in ('cabine-001','cabine-002','cabine-003'):
        def band(metric):
            return ' / '.join(format(x,'g') for x in active.limits(cabin,metric))
        rows.append(('001 e 004–012' if cabin=='cabine-001' else cabin[-3:])+' · '+band('TEMPERATURA')+' °C · '+band('CORRENTE')+' A')
    strip.update(type='text',options={'mode':'markdown','content':' &nbsp; **|** &nbsp; '.join(rows)})
    for key in ('datasource','fieldConfig','targets','pluginVersion','description'): strip.pop(key,None)
    d['panels'].insert(0,strip)
