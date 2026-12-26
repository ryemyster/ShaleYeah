#!/usr/bin/env bash
# Temporary (#1214): samples memory and CPU once a second while a job runs. Never merged.
nohup bash -c '
echo "epoch,used_mb,total_mb,swap_mb,busy_jiffies,total_jiffies,load1" > "$RUNNER_TEMP/measure.csv"
while :; do
  read -r total avail stotal sfree < <(awk "/^MemTotal/{t=\$2}/^MemAvailable/{a=\$2}/^SwapTotal/{s=\$2}/^SwapFree/{f=\$2}END{print t,a,s,f}" /proc/meminfo)
  read -r busy all < <(awk "/^cpu /{idle=\$5+\$6;for(i=2;i<=9;i++)n+=\$i;print n-idle,n}" /proc/stat)
  echo "$(date +%s),$(((total-avail)/1024)),$((total/1024)),$(((stotal-sfree)/1024)),$busy,$all,$(cut -d" " -f1 /proc/loadavg)" >> "$RUNNER_TEMP/measure.csv"
  sleep 1
done' > /dev/null 2>&1 &
