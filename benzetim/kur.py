#!/usr/bin/env python3
"""Sanal ev ağı: her cihaz ayrı bir network namespace. Root ister, gerçek ağa dokunmaz.
   python3 kur.py kur | sil     Adlar ah- ile başlar; yalnızca bunları siler."""
import json, os, signal, subprocess, sys, time
B = os.path.dirname(os.path.abspath(__file__)); D = '/tmp/ag-benzetim'
A = json.load(open(f'{B}/ag.json')); N = A['ag']; C = {c['ad']: c for c in A['cihazlar']}

def k(s, ns=None, ok=False):
    r = subprocess.run((['ip', 'netns', 'exec', f'ah-{ns}'] if ns else []) + (s.split() if isinstance(s, str) else s), capture_output=True, text=True)
    if r.returncode and not ok: sys.exit(f'{ns}: {s}\n{r.stderr}')
    return r.stdout
def sys_(ns, key, v): k(['sysctl', '-qw', f'{key}={v}'], ns)
def tbf(ns, dev, mbps): k(f'tc qdisc add dev {dev} root tbf rate {mbps}mbit burst {max(32, int(mbps*1000/8/250))}kb latency 60ms', ns)

def sil():
    try:
        for p in open(f'{D}/pidler').read().split():
            try:
                if D in open(f'/proc/{p}/environ').read() or 'ag-benzetim' in open(f'/proc/{p}/cmdline').read(): os.kill(int(p), signal.SIGTERM)
            except (FileNotFoundError, ProcessLookupError): pass
    except FileNotFoundError: pass
    for l in k('ip netns list').splitlines():
        if l.startswith('ah-'): k(f'ip netns del {l.split()[0]}', ok=True)
    try: os.remove(f'{D}/pidler')
    except FileNotFoundError: pass

def baslat(cmd, ns=None, env=None, log=None):
    p = subprocess.Popen((['ip', 'netns', 'exec', f'ah-{ns}'] if ns else []) + cmd, stdout=open(f'{D}/{log or "cikti"}.log', 'ab'), stderr=subprocess.STDOUT,
                         env={**os.environ, 'AG_BENZETIM': D, **(env or {})}, start_new_session=True)
    open(f'{D}/pidler', 'a').write(f'{p.pid}\n')
    return p

def adres(c, dev='eth0', ns=None):
    ns = ns or c['ad']
    k(f'ip link set {dev} address {c["mac"]}', ns); k(f'ip link set {dev} up', ns)
    k(f'ip addr add {N}.{c["ip"]}/24 dev {dev}', ns)
    if c['ad'] != 'modem': k(f'ip route add default via {N}.1', ns)

def kur():
    os.makedirs(D, exist_ok=True); sil()
    subprocess.run(['go', 'build', '-o', f'{D}/ag-benzetim-hava', '.'], cwd=f'{B}/hava', check=True)
    for ad in C:
        k(f'ip netns add ah-{ad}'); k('ip link set lo up', ad); k(['sysctl', '-qw', 'net.ipv6.conf.all.disable_ipv6=1'], ad, ok=True)
    k('ip link add br0 type bridge', 'modem'); k('ip link set br0 type bridge stp_state 0 forward_delay 0', 'modem'); adres(C['modem'], 'br0')
    for bant in ('5', '2.4'):
        l = [c for c in C.values() if c.get('hat') == bant]
        baslat([f'{D}/ag-benzetim-hava', bant] + [f'{c["ad"]}:{c["mbps"]}' + (':uyku' if c.get('uyur') else '') for c in l], log='hava')
        time.sleep(.5)
        for c in l:
            k(f'ip link set i-{c["ad"]} netns ah-{c["ad"]}'); k(f'ip link set i-{c["ad"]} name wlan0', c['ad'])
            k(f'ip link set m-{c["ad"]} netns ah-modem'); k(f'ip link set m-{c["ad"]} master br0', 'modem'); k(f'ip link set m-{c["ad"]} up', 'modem')
            adres(c, 'wlan0')
    for c in C.values():
        if c.get('hat') == 'kablo':
            k(f'ip link add eth0 netns ah-{c["ad"]} type veth peer name k-{c["ad"]} netns ah-modem')
            k(f'ip link set k-{c["ad"]} master br0', 'modem'); k(f'ip link set k-{c["ad"]} up', 'modem')
            # TSO açıkken tbf 64 KB'lik parçaları gönderir, gerçek kart gibi davranmaz.
            k('ethtool -K eth0 tso off gso off', c['ad'], ok=True); k(f'ethtool -K k-{c["ad"]} tso off gso off', 'modem', ok=True)
            tbf(c['ad'], 'eth0', c['mbps']); tbf('modem', f'k-{c["ad"]}', c['mbps']); adres(c)
    # Tekrarlayıcı: arkasındaki cihaz adına kendi MAC adresiyle yanıt verir (proxy ARP).
    c = C['kamera']
    # Kendi havası var: orada da gidiş ve dönüş aynı havayı paylaşır.
    baslat([f'{D}/ag-benzetim-hava', 'tekrar', f'kamera:{c["mbps"]}'], log='hava'); time.sleep(.5)
    k('ip link set i-kamera netns ah-kamera'); k('ip link set i-kamera name wlan0', 'kamera')
    k('ip link set m-kamera netns ah-tekrar'); k('ip link set m-kamera name arka', 'tekrar'); k('ip link set arka up', 'tekrar'); adres(c, 'wlan0')
    for s, v in (('ip_forward', 1), ('conf.wlan0.proxy_arp', 1), ('conf.arka.proxy_arp', 1)): sys_('tekrar', f'net.ipv4.{s}', v)
    for s in ('all', 'wlan0', 'arka'): sys_('tekrar', f'net.ipv4.conf.{s}.send_redirects', 0)
    k(f'ip route add {N}.{c["ip"]}/32 dev arka', 'tekrar')
    k(f'ip route add 224.0.0.0/4 dev wlan0', 'tekrar', ok=True)
    for c in C.values():
        if c.get('pingsiz'): sys_(c['ad'], 'net.ipv4.icmp_echo_ignore_all', 1)
        if c.get('kucukPing'): [sys_(c['ad'], f'net.ipv4.ipfrag_{x}_thresh', 0) for x in ('low', 'high')] # parçalı ping'i birleştiremez
        sys_(c['ad'], 'net.ipv4.ping_group_range', '0 2147483647')
        if c['ad'] not in ('masaustu', 'laptop'): baslat(['node', f'{B}/cihaz.mjs', c['ad']], c['ad'], log='cihazlar')
    # Laptopun kartı işletim sistemine Wi-Fi olarak görünsün: /sys altındaki kaydın kopyası ve iw yerine geçen betik.
    os.makedirs(f'{D}/laptop-bin', exist_ok=True)
    open(f'{D}/laptop-bin/iw', 'w').write('#!/bin/sh\ncat <<X\nConnected to 50:ff:20:3a:10:05 (on wlan0)\n\tSSID: Ev\n\tfreq: 5220\n\tsignal: -52 dBm\n\trx bitrate: 866.7 MBit/s\n\ttx bitrate: 780.0 MBit/s\nX\n')
    os.chmod(f'{D}/laptop-bin/iw', 0o755)
    open(f'{D}/laptop.sh', 'w').write(f'''#!/bin/sh
export PATH={D}/laptop-bin:$PATH
s={D}/laptop-sys; mkdir -p $s; mount -t tmpfs ag $s
for n in lo wlan0; do mkdir -p $s/$n/statistics; for f in address addr_len type mtu ifindex operstate carrier flags speed; do cat /sys/class/net/$n/$f > $s/$n/$f 2>/dev/null; done; done
mkdir -p $s/wlan0/wireless; mount --bind $s /sys/class/net; exec "$@"
''')
    os.chmod(f'{D}/laptop.sh', 0o755)
    print('hazır:', ' '.join(C))

{'kur': kur, 'sil': sil}[sys.argv[1]]()
