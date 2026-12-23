# 反例阅读

全部为合成素材，部分文件故意触发检查。

- nested.json 的四重边框遮蔽了变换关系。对照 ../golden/wave.json，直接展示输入波形。
- unaligned.json 的右图视窗留白不对称，峰高无法直接比较。对照 ../golden/compare.json，统一视窗、时间轴和幅度范围。
- dense.json 重复内部代号和清单，正文溢出。按 ../golden/method.json 拆成可复核的步骤，保留有效条件。
- tiny.json 缩到半页后刻度难辨。按最终 pt 反推源字号，或改全宽再检查。
