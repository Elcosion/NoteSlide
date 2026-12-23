---
title: 从曲线读出衰减规律
meetingAndDate: 数学演示   /   模拟数据
surface: apple-light
theme: bright
hideAllAccents: false
transition: fade
---
layout: cover-minimal
eyebrow: 数学实验   /   01
title: 从曲线读出衰减规律
authors: 每秒减去相同的量，还是减去相同的比例？
affiliation: 两个模型的数值模拟
---
layout: two-figure-compare
title: 两条曲线都从 1 开始，下降速度有何不同？
subtitle: 横轴为时间，纵轴为剩余量与初值之比。圆点标出每秒的取值。
notes: 先让观众比较每秒下降的距离，再看相邻两点的比值。
### 每秒减去初值的四分之一
```svg
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="335" viewBox="0 0 640 335">
<path d="M78 34H592M78 154H592M78 274H592" stroke="#D9DFE6" stroke-width="2"/>
<path d="M78 24V274H603" stroke="#566374" fill="none" stroke-width="2"/>
<g font-family="Arial" font-size="19" fill="#465163">
<text x="25" y="41">1.0</text><text x="25" y="161">0.5</text><text x="41" y="280">0</text>
<text x="72" y="303">0</text><text x="200" y="303">1</text><text x="328" y="303">2</text><text x="456" y="303">3</text><text x="584" y="303">4</text><text x="305" y="329">t (s)</text></g>
<path d="M78 34.00 L94 41.50 L110 49.00 L126 56.50 L142 64.00 L158 71.50 L174 79.00 L190 86.50 L206 94.00 L222 101.50 L238 109.00 L254 116.50 L270 124.00 L286 131.50 L302 139.00 L318 146.50 L334 154.00 L350 161.50 L366 169.00 L382 176.50 L398 184.00 L414 191.50 L430 199.00 L446 206.50 L462 214.00 L478 221.50 L494 229.00 L510 236.50 L526 244.00 L542 251.50 L558 259.00 L574 266.50 L590 274.00" fill="none" stroke="#0076D6" stroke-linejoin="round" stroke-width="5"/>
<circle cx="78" cy="34" r="7" fill="#0076D6" stroke="white" stroke-width="2"/><circle cx="206" cy="94" r="7" fill="#0076D6" stroke="white" stroke-width="2"/><circle cx="334" cy="154" r="7" fill="#0076D6" stroke="white" stroke-width="2"/><circle cx="462" cy="214" r="7" fill="#0076D6" stroke="white" stroke-width="2"/><circle cx="590" cy="274" r="7" fill="#0076D6" stroke="white" stroke-width="2"/>
</svg>
```
### 每秒减去剩余量的一半
```svg
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="335" viewBox="0 0 640 335">
<path d="M78 34H592M78 154H592M78 274H592" stroke="#D9DFE6" stroke-width="2"/>
<path d="M78 24V274H603" stroke="#566374" fill="none" stroke-width="2"/>
<g font-family="Arial" font-size="19" fill="#465163">
<text x="25" y="41">1.0</text><text x="25" y="161">0.5</text><text x="41" y="280">0</text>
<text x="72" y="303">0</text><text x="200" y="303">1</text><text x="328" y="303">2</text><text x="456" y="303">3</text><text x="584" y="303">4</text><text x="305" y="329">t (s)</text></g>
<path d="M78 34.00 L94 53.92 L110 72.18 L126 88.93 L142 104.29 L158 118.38 L174 131.30 L190 143.14 L206 154.00 L222 163.96 L238 173.09 L254 181.47 L270 189.15 L286 196.19 L302 202.65 L318 208.57 L334 214.00 L350 218.98 L366 223.55 L382 227.73 L398 231.57 L414 235.09 L430 238.32 L446 241.28 L462 244.00 L478 246.49 L494 248.77 L510 250.87 L526 252.79 L542 254.55 L558 256.16 L574 257.64 L590 259.00" fill="none" stroke="#008679" stroke-linejoin="round" stroke-width="5"/>
<circle cx="78" cy="34" r="7" fill="#008679" stroke="white" stroke-width="2"/><circle cx="206" cy="154" r="7" fill="#008679" stroke="white" stroke-width="2"/><circle cx="334" cy="214" r="7" fill="#008679" stroke="white" stroke-width="2"/><circle cx="462" cy="244" r="7" fill="#008679" stroke="white" stroke-width="2"/><circle cx="590" cy="259" r="7" fill="#008679" stroke="white" stroke-width="2"/>
</svg>
```
> 第 2 秒 | 线性模型还剩初值的 50%，指数模型只剩 25%。
---
layout: blank
title: 用差值与比值检验两种模型
subtitle: 设初值为 1，时间 t 以秒计。只考察前 4 秒。
reveal: true
### 线性衰减 {step=1}
相邻两秒的**差值**恒定。
$$L(t)=1-\frac{t}{4}$$
每过一秒，剩余量减少 0.25。
### 指数衰减 {step=2} {tinted}
相邻两秒的**比值**恒定。
$$E(t)=2^{-t}$$
每过一秒，剩余量变为上一秒的 50%。
---
layout: blank
title: 第 4 秒，指数模型还剩初值的 6.25%
citation: 数据由两条模型公式直接计算。
### 逐秒取值
| 时间 (s) | 线性模型 | 指数模型 |
| --- | --- | --- |
| 0 | 1 | 1 |
| 1 | 0.75 | 0.5 |
| 2 | 0.5 | 0.25 |
| 3 | 0.25 | 0.125 |
| 4 | 0 | 0.0625 | {highlight}
### 如何理解零点？ {tinted}
线性模型在第 4 秒降到零。若剩余量不能为负，就不能继续沿这条直线外推。

指数模型每秒减半，在任意有限时刻都大于零。
---
layout: thank-you-minimal
thanks: 谢谢大家！
contact: 如果把采样间隔改为两秒，两次读数的比值会怎样变化？
---
layout: blank
backup: true
title: 每两秒采样一次，指数模型读数变为上次的四分之一
### 两次减半 {align=middle}
$$\frac{E(t+2)}{E(t)}=2^{-2}=\frac{1}{4}$$
例如第 2 秒读数为 0.25，第 4 秒降至 0.0625。
