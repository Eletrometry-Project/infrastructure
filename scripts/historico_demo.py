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
            for i in (1, 2, 3):
                if series == 'dia':
                    cycle = (day + i) % (9 - i)
                    level = cycle if cycle < 4 else 0
                else:
                    # One current critical cabin, one recovering and one near nominal.
                    step = (tick // 40) % 4
                    level = {1: 0, 2: (3, 3, 1, 0)[step], 3: (2, 1, 3, 3)[step]}[i]
                for kind in ('temperatura', 'corrente'):
                    amp = kind == 'corrente'
                    value = ([272,468,531,589] if amp else [47,74,84,95])[level]
                    wave = sin(tick / 17 + i) * (3 if amp else 0.8)
                    phases = [round(value + wave,2), round(value*(0.74 if i == 2 else .97)+wave,2), round(value*.92-wave,2)]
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
        seed(db, datetime.now(timezone.utc).replace(tzinfo=None))
        print('Historico sintetico pronto: 365 dias e 10 minutos recentes nas tres cabines. run_id=' + RUN)
    finally:
        db.close()
