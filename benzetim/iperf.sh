#!/bin/sh
# Aynı yolları bağımsız bir araçla ölçer (iperf3, 4 akış, ilk saniye atılır). Uygulama ölçüm yapmazken çalıştır.
o() { # kimden kime ip
  for y in "" -R; do ip netns exec ah-$2 iperf3 -s -1 -D -p 52$4 >/dev/null; sleep .1; ip netns exec ah-$1 iperf3 -c 192.168.1.$3 -p 52$4 -P 4 -O 1 -t 3 $y -J | node -e "const j=JSON.parse(require('fs').readFileSync(0));console.log('$1 > $2','$y'?'←':'→',(j.end.sum_received.bits_per_second/1e6).toFixed(1))"; done; }
o masaustu nas 12 01; o masaustu laptop 30 02; o masaustu telefon 31 03; o masaustu tablet 32 04; o laptop telefon 31 05; o laptop tablet 32 06; o telefon tablet 32 07
