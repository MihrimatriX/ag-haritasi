#!/bin/sh
# Merkezi, laptop programını ve iki telefon sayfasını sanal ağda başlatır. Önce: python3 kur.py kur
D=/tmp/ag-benzetim; B=$(cd "$(dirname "$0")" && pwd); P=${1:-/tmp/ag-cikti/linux/AgHaritasi}
ns() { n=$1; shift; AG_BENZETIM=$D ip netns exec ah-$n env HOME=$D/ev-$n AGHARITASI_VERI=$D/veri-$n unshare --uts sh -c 'hostname "$0"; exec "$@"' "$@" & echo $! >> $D/pidler; }
rm -rf $D/veri-*; : > $D/merkez.log
AGHARITASI_GUNLUK=1 ns masaustu MASAUSTU "$P" --penceresiz > $D/merkez.log 2>&1
for i in $(seq 50); do U=$(grep -o 'http://127.*' $D/merkez.log | head -1); [ -n "$U" ] && break; sleep .1; done
echo "$U" > $D/adres
PORT=$(echo "$U" | sed 's/.*:\([0-9]*\)\/.*/\1/')
AGHARITASI_PENCERESIZ=1 ns laptop LAPTOP-7QK2 $D/laptop.sh "$P" --katil http://192.168.1.10:$PORT > $D/laptop.log 2>&1
for t in telefon tablet; do ns $t $t node "$B/sayfa.mjs" http://192.168.1.10:$PORT $t > $D/$t.log 2>&1; done
cat $D/adres
