#!/bin/sh
# iperf3 ile uygulamanın aynı yoldaki sonucunu yan yana koyar.
cd "$(dirname "$0")"; sh iperf.sh
ip netns exec ah-masaustu node tekrar.mjs "$(cat /tmp/ag-benzetim/adres)" 1 10 12 10 30 10 31 10 32 30 31 30 32 31 32
