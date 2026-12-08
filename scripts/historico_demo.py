"""Cria leituras explicitamente sinteticas na tabela do laboratorio via SSM."""
from datetime import datetime, timedelta, timezone
from math import sin
from itertools import islice

RUN = 'demo-historico-v1'
INSERT = """INSERT INTO leituras
(event_id,run_id,cabine_id,tipo,coletado_em,recebido_em,sequencia,
 fase_a,fase_b,fase_c,qualidade_a,qualidade_b,qualidade_c)
 VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'ok','ok','ok')
 ON DUPLICATE KEY UPDATE event_id=VALUES(event_id)"""


def readings(now):
    if __name__ == '__main__':
        from lab_remote import demo_values
    else:
        from deploy.lab_remote import demo_values
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    # Daily bursts persist past the ELT minimum time; the gaps separate events.
    daily = (midnight - timedelta(days=n) + timedelta(hours=12, seconds=s)
             for n in range(365, 0, -1) for s in (0, 5, 10, 15))
    end = now.replace(microsecond=0) - timedelta(seconds=now.second % 5)
    recent = (end - timedelta(seconds=s) for s in range(600, -1, -5))
    for series, moments in [('dia', daily), ('recente', recent)]:
        for when in moments:
            tick = int(when.replace(tzinfo=timezone.utc).timestamp())
            day = when.toordinal()
            for i in range(1,13):
                if series == 'dia':
                    cycle = (day + i) % ((9 - i) if i<=3 else (17+i))
                    level = cycle if cycle < 4 else 0
                else:
                    # One current critical cabin, one recovering and one near nominal.
                    step = (tick // 40) % 4
                    level = {1: 0, 2: (3, 3, 1, 0)[step], 3: (2, 1, 3, 3)[step]}.get(i,0)
                for kind in ('temperatura', 'corrente'):
                    amp = kind == 'corrente'
                    value = ([272,468,531,589] if amp else [47,74,84,95])[level]
                    wave = sin(tick / 17 + i) * (3 if amp else 0.8)
                    phases = [round(value + wave,2), round(value*(0.74 if i == 2 else .97)+wave,2), round(value*.92-wave,2)]
                    if series == 'recente' and i == 2 and (end-when).total_seconds() <= 35:
                        # Stable interval for the 90 -> 85 C demonstration.
                        phases = [330,316,310] if amp else [87,76,73]
                    if series=='recente' and i==3 and (end-when).total_seconds()<=35:
                        phases=[374,363,352] if amp else [93,78,75]
                    if i>3:
                        if series=='recente':
                            currents,temps=demo_values(600-int((end-when).total_seconds()),i)
                            phases=currents if amp else temps
                        elif level==0:
                            base=(360,335,370,280,265,290,350,375,335,167,195,230)[i-1]
                            load=base*(.68 if when.weekday()>=5 and i not in (7,8,9) else 1)
                            v=load if amp else 35+load*.068
                            phases=[round(v*f+wave,2) for f in (1,.97,.94)]
                    yield (f'{RUN}:{series}:{tick}:{i}:{kind}',RUN,f'cabine-{i:03}',kind,when,when,tick,*phases)


def seed(db, now):
    rows = readings(now)
    db.autocommit = False
    try:
        with db.cursor() as cursor:
            while batch := list(islice(rows, 360)):
                cursor.executemany(INSERT,batch)
        db.commit()
    except Exception:
        db.rollback()
        raise


if __name__ == '__main__':
    import sys
    sys.path.insert(0, '/opt/eletrometry')
    from lab_remote import database, settings
    db = database(settings())
    try:
        now = datetime.now(timezone.utc)
        seed(db, now.replace(tzinfo=None))
        end = now.replace(microsecond=0) - timedelta(seconds=now.second % 5)
        with db.cursor() as cursor:
            cursor.execute("""SELECT cabine_id,tipo,COUNT(*),COUNT(DISTINCT DATE(coletado_em)),
                              MAX(CASE WHEN coletado_em=%s THEN fase_a END)
                              FROM leituras WHERE run_id=%s AND coletado_em BETWEEN %s AND %s
                              GROUP BY cabine_id,tipo ORDER BY cabine_id,tipo""",
                           (end.replace(tzinfo=None),RUN,(end-timedelta(days=120)).replace(tzinfo=None),end.replace(tzinfo=None)))
            groups=cursor.fetchall()
        for cabin,kind,count,days,latest in groups:
            print(f"{cabin} {kind}: {count} leituras em {days} dias, ultima fase R = {latest}")
        if len(groups)!=24 or any(days<119 or latest is None for _,_,_,days,latest in groups):
            raise RuntimeError("Cobertura incompleta. Confira o intervalo e as permissoes do MySQL.")
        if not any(c=='cabine-002' and k=='temperatura' and v==87 for c,k,_,_,v in groups):
            print("Amostra anterior preservada. Repita historico-demo apos cinco segundos.")
        print("DEMO_END_MS="+str(int(end.timestamp())*1000+1))
        print("Congele o Grafana neste instante UTC para comparar as regras:", datetime.now(timezone.utc).isoformat())
        print('Historico sintetico pronto: 365 dias e 10 minutos recentes nas 12 cabines. run_id=' + RUN)
    finally:
        db.close()
