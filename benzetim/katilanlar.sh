#!/bin/bash
# Laptop programını ve iki telefon sayfasını başlatır (merkez zaten açıkken).  katilanlar.sh <program>
D=/tmp/ag-benzetim; B=$(cd "$(dirname "$0")" && pwd)
ns() { n=$1; shift; AG_BENZETIM=$D setsid ip netns exec ah-$n env HOME=$D/ev-$n AGHARITASI_VERI=$D/veri-$n unshare --uts sh -c 'hostname "$0"; exec "$@"' "$@" & echo $! >> $D/pidler; }
AGHARITASI_PENCERESIZ=1 ns laptop LAPTOP-7QK2 $D/laptop.sh "$1" --katil http://192.168.1.10:8790 > $D/laptop.log 2>&1
for t in telefon tablet; do ns $t $t node "$B/sayfa.mjs" http://192.168.1.10:8790 $t > $D/$t.log 2>&1; done
