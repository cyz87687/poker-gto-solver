/* practice-bank.js —— 翻后 3bet 底池题库（自动生成，请勿手改）
 * 生成脚本：scripts/build-practice-bank.mjs
 * 数据来源：本仓库 solveCore（V1.41 模型），每个场景/手牌均为真实求解输出。
 */
export const PRACTICE_BANK = {
 "generatedAt": "2026-12-30",
 "solverVersion": "V1.41",
 "lessons": [
  {
   "id": "post3_flop_ip_k72",
   "group": "翻后 · 3Bet 底池",
   "title": "3bet 底池 · K 高彩虹面（面对 1/3 底池下注）",
   "subtitle": "BTN 跟 BB 3bet · 翻牌 IP · 下注 6.5 BB",
   "weight": "极高",
   "kind": "postflop",
   "scenarioId": "p3_flop_ip_k72",
   "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
   "note": "3bet 底池 SPR≈4.6，BB 翻牌 1/3 底池持续下注：顶对好踢脚与超对以跟注为主，强成牌混合加注，空气与弱听牌弃牌。"
  },
  {
   "id": "post3_flop_ip_964",
   "group": "翻后 · 3Bet 底池",
   "title": "3bet 底池 · 低牌彩虹面（面对 1/3 底池下注）",
   "subtitle": "BTN 跟 BB 3bet · 翻牌 IP · 下注 7 BB",
   "weight": "极高",
   "kind": "postflop",
   "scenarioId": "p3_flop_ip_964",
   "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
   "note": "低牌面里 AA/KK 是超对，BB 的 3bet 范围并无太多 9x 大牌；听牌与中对子应对价格敏感，注意阻挡与后门潜力。"
  },
  {
   "id": "post3_flop_ip_a52",
   "group": "翻后 · 3Bet 底池",
   "title": "3bet 底池 · A 高干燥面（面对 1/3 底池下注）",
   "subtitle": "BTN 跟 BB 3bet · 翻牌 IP · 下注 6.5 BB",
   "weight": "极高",
   "kind": "postflop",
   "scenarioId": "p3_flop_ip_a52",
   "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
   "note": "A 高面对 3bet 范围高度有利：BB 有大量 AK/AQ/A5s 等 A 牌，Hero 的 KK/QQ 面对持续下注只能按价格与踢脚精确取舍。"
  },
  {
   "id": "post3_turn_ip_k72t",
   "group": "翻后 · 3Bet 底池",
   "title": "3bet 底池 · K 高面转牌（面对半池第二枪）",
   "subtitle": "BTN 跟 BB 3bet · 翻牌跟注 · 转牌下注 16 BB",
   "weight": "高",
   "kind": "postflop",
   "scenarioId": "p3_turn_ip_k72t",
   "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
   "note": "转牌 T 改善了顺子听牌与两对组合；BB 过牌-跟注后转牌主动领打，价值/诈唬结构明显收窄，薄顶对与听牌要重算赔率。"
  },
  {
   "id": "post3_river_ip_k72t3",
   "group": "翻后 · 3Bet 底池",
   "title": "3bet 底池 · K 高面河牌（面对大注）",
   "subtitle": "BTN 跟 BB 3bet · 过牌到河牌 · BB 下注 30 BB",
   "weight": "极高",
   "kind": "postflop",
   "scenarioId": "p3_river_ip_k72t3",
   "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
   "note": "河牌大注要求按抓诈门槛（需胜率 ≈ facing/(pot+facing)）判断：单层顶对与弱两对面对价值/诈唬极化范围时差异显著。"
  },
  {
   "id": "post3_flop_oop_a73",
   "group": "翻后 · 3Bet 底池",
   "title": "3bet 底池 · A 高面先手方（OOP 过牌还是下注）",
   "subtitle": "BB 3bet 后 OOP 先动 · 过牌 / 下注 6.5 BB",
   "weight": "高",
   "kind": "postflop",
   "scenarioId": "p3_flop_oop_a73",
   "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
   "note": "3bet 方在 A 高面拥有范围与坚果优势，但对手跟 3bet 后同样有大量 Ax；OOP 需要用下注频率与尺度控制底池。"
  },
  {
   "id": "post3_flop_oop_964",
   "group": "翻后 · 3Bet 底池",
   "title": "3bet 底池 · 低牌面先手方（OOP 过牌还是下注）",
   "subtitle": "BB 3bet 后 OOP 先动 · 过牌 / 下注 6.5 BB",
   "weight": "高",
   "kind": "postflop",
   "scenarioId": "p3_flop_oop_964",
   "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
   "note": "低牌面 BB 的 3bet 范围以高张与对子为主，与对手跟 3bet 范围交叠少；这是 cbet 频率最高的典型牌面之一。"
  }
 ],
 "scenarios": {
  "p3_flop_ip_k72": {
   "id": "p3_flop_ip_k72",
   "title": "3bet 底池 · K 高彩虹面（面对 1/3 底池下注）",
   "subtitle": "BTN 跟 BB 3bet · 翻牌 IP · 下注 6.5 BB",
   "note": "3bet 底池 SPR≈4.6，BB 翻牌 1/3 底池持续下注：顶对好踢脚与超对以跟注为主，强成牌混合加注，空气与弱听牌弃牌。",
   "board": [
    "Kh",
    "7s",
    "2c"
   ],
   "positions": {
    "hero": "BTN",
    "villain": "BB"
   },
   "tableSize": 6,
   "stackBB": 100,
   "actions": [
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "RAISE_TO",
     "amountBB": 2.5
    },
    {
     "street": "PREFLOP",
     "actor": "BB",
     "type": "RAISE_TO",
     "amountBB": 9
    },
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "CALL",
     "amountBB": 6.5
    },
    {
     "street": "FLOP",
     "actor": "BB",
     "type": "BET",
     "amountBB": 6.5
    }
   ],
   "sizes": [
    0.5
   ],
   "pot": 24.5,
   "facingBet": 6.5,
   "options": [
    {
     "key": "fold",
     "label": "弃牌",
     "freqKey": "fold",
     "type": "FOLD"
    },
    {
     "key": "call",
     "label": "跟注 6.5 BB",
     "freqKey": "call",
     "type": "CALL"
    },
    {
     "key": "raise",
     "label": "加注至 22.0 BB",
     "freqKey": "raise",
     "type": "RAISE"
    }
   ],
   "grid": [
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "3c3d",
       "3c3h",
       "3c3s",
       "3d3h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "4c4d",
       "4c4h",
       "4c4s",
       "4d4h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0.998,
      "raise": 0.002,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "5c4c",
       "5d4d",
       "5h4h",
       "5s4s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "5c5d",
       "5c5h",
       "5c5s",
       "5d5h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.641,
      "raise": 0.359,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "6c5c",
       "6d5d",
       "6h5h",
       "6s5s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "6c6d",
       "6c6h",
       "6c6s",
       "6d6h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "7c6c",
       "7d6d",
       "7h6h"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "7c7d",
       "7c7h",
       "7d7h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.666,
      "raise": 0.334,
      "main": "call",
      "mix": true,
      "n": 3,
      "cards": [
       "8c7c",
       "8d7d",
       "8h7h"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "8c8d",
       "8c8h",
       "8c8s",
       "8d8h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.463,
      "raise": 0.537,
      "main": "raise",
      "mix": true,
      "n": 4,
      "cards": [
       "9c8c",
       "9d8d",
       "9h8h",
       "9s8s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "9c9d",
       "9c9h",
       "9c9s",
       "9d9h"
      ]
     },
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.82,
      "raise": 0.18,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Tc8c",
       "Td8d",
       "Th8h",
       "Ts8s"
      ]
     },
     {
      "fold": 0,
      "call": 0.82,
      "raise": 0.18,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Tc9c",
       "Td9d",
       "Th9h",
       "Ts9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.833,
      "raise": 0.167,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "TcTd",
       "TcTh",
       "TcTs",
       "TdTh"
      ]
     },
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.82,
      "raise": 0.18,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Jc9c",
       "Jd9d",
       "Jh9h",
       "Js9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.82,
      "raise": 0.18,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "JcTc",
       "JdTd",
       "JhTh",
       "JsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "JcJd",
       "JcJh",
       "JcJs",
       "JdJh"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 9,
      "cards": [
       "KcJd",
       "KcJh",
       "KcJs",
       "KdJc"
      ]
     },
     {
      "fold": 0,
      "call": 0.94,
      "raise": 0.06,
      "main": "call",
      "mix": false,
      "n": 12,
      "cards": [
       "AcJd",
       "AcJh",
       "AcJs",
       "AdJc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.641,
      "raise": 0.359,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Qc9c",
       "Qd9d",
       "Qh9h",
       "Qs9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.82,
      "raise": 0.18,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "QcTc",
       "QdTd",
       "QhTh",
       "QsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0.642,
      "raise": 0.358,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "QcJc",
       "QdJd",
       "QhJh",
       "QsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "QcQd",
       "QcQh",
       "QcQs",
       "QdQh"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 9,
      "cards": [
       "KcQd",
       "KcQh",
       "KcQs",
       "KdQc"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 12,
      "cards": [
       "AcQd",
       "AcQh",
       "AcQs",
       "AdQc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Kc6c",
       "Kd6d",
       "Ks6s"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Kc8c",
       "Kd8d",
       "Ks8s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Kc9c",
       "Kd9d",
       "Ks9s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "KcTc",
       "KdTd",
       "KsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "KcJc",
       "KdJd",
       "KsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "KcQc",
       "KdQd",
       "KsQs"
      ]
     },
     null,
     null
    ],
    [
     {
      "fold": 0,
      "call": 0.667,
      "raise": 0.333,
      "main": "call",
      "mix": true,
      "n": 3,
      "cards": [
       "Ad2d",
       "Ah2h",
       "As2s"
      ]
     },
     {
      "fold": 0,
      "call": 0.641,
      "raise": 0.359,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Ac3c",
       "Ad3d",
       "Ah3h",
       "As3s"
      ]
     },
     {
      "fold": 0,
      "call": 0.998,
      "raise": 0.002,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac4c",
       "Ad4d",
       "Ah4h",
       "As4s"
      ]
     },
     {
      "fold": 0,
      "call": 0.998,
      "raise": 0.002,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac5c",
       "Ad5d",
       "Ah5h",
       "As5s"
      ]
     },
     {
      "fold": 0,
      "call": 0.998,
      "raise": 0.002,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac6c",
       "Ad6d",
       "Ah6h",
       "As6s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac7c",
       "Ad7d",
       "Ah7h"
      ]
     },
     {
      "fold": 0,
      "call": 0.642,
      "raise": 0.358,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Ac8c",
       "Ad8d",
       "Ah8h",
       "As8s"
      ]
     },
     {
      "fold": 0,
      "call": 0.82,
      "raise": 0.18,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Ac9c",
       "Ad9d",
       "Ah9h",
       "As9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.821,
      "raise": 0.179,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "AcTc",
       "AdTd",
       "AhTh",
       "AsTs"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "AcJc",
       "AdJd",
       "AhJh",
       "AsJs"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "AcQc",
       "AdQd",
       "AhQh",
       "AsQs"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "AcAd",
       "AcAh",
       "AcAs",
       "AdAh"
      ]
     }
    ]
   ],
   "hands": {
    "AA": {
     "cards": [
      "Ac",
      "Ad"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0001,
       "ev": 18.66
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.9999,
       "ev": 32.08
      }
     ],
     "equityVsVillainRange": 0.863
    },
    "KK": {
     "cards": [
      "Kc",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0,
       "ev": 23.88
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 1,
       "ev": 43.44
      }
     ],
     "equityVsVillainRange": 0.974
    },
    "QQ": {
     "cards": [
      "Qc",
      "Qd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0057,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.9113,
       "ev": 7.61
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.083,
       "ev": 4.01
      }
     ],
     "equityVsVillainRange": 0.598
    },
    "JJ": {
     "cards": [
      "Jc",
      "Jd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.087,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.9092,
       "ev": 3.52
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.0038,
       "ev": -4.71
      }
     ],
     "equityVsVillainRange": 0.517
    },
    "AKs": {
     "cards": [
      "Ac",
      "Kc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0058,
       "ev": 16.84
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.9942,
       "ev": 24.55
      }
     ],
     "equityVsVillainRange": 0.833
    },
    "AKo": {
     "cards": [
      "Ac",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0024,
       "ev": 16.08
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.9976,
       "ev": 25.11
      }
     ],
     "equityVsVillainRange": 0.833
    },
    "AQs": {
     "cards": [
      "Ac",
      "Qc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.6727,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.3272,
       "ev": -1.08
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.0001,
       "ev": -13.78
      }
     ],
     "equityVsVillainRange": 0.352
    },
    "KQs": {
     "cards": [
      "Kc",
      "Qc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0001,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.4765,
       "ev": 12.52
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.5234,
       "ev": 12.66
      }
     ],
     "equityVsVillainRange": 0.728
    },
    "KJs": {
     "cards": [
      "Kc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0001,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.5956,
       "ev": 12.63
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.4043,
       "ev": 12.05
      }
     ],
     "equityVsVillainRange": 0.735
    },
    "KTs": {
     "cards": [
      "Kc",
      "Tc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0002,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.8758,
       "ev": 12.53
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.124,
       "ev": 9.6
      }
     ],
     "equityVsVillainRange": 0.738
    },
    "K9s": {
     "cards": [
      "Kc",
      "9c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0002,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.8661,
       "ev": 12.42
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.1337,
       "ev": 9.62
      }
     ],
     "equityVsVillainRange": 0.726
    },
    "A5s": {
     "cards": [
      "Ac",
      "5c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.8172,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.1828,
       "ev": -2.25
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0,
       "ev": -16.15
      }
     ],
     "equityVsVillainRange": 0.232
    },
    "76s": {
     "cards": [
      "7c",
      "6c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.6339,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.3661,
       "ev": -0.82
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0,
       "ev": -15.71
      }
     ],
     "equityVsVillainRange": 0.446
    },
    "54s": {
     "cards": [
      "5c",
      "4c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.926,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.074,
       "ev": -3.79
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0,
       "ev": -19.57
      }
     ],
     "equityVsVillainRange": 0.17
    },
    "AJo": {
     "cards": [
      "Ac",
      "Jd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.8142,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.1858,
       "ev": -2.22
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0,
       "ev": -16.02
      }
     ],
     "equityVsVillainRange": 0.246
    },
    "QJs": {
     "cards": [
      "Qc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.7257,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.2743,
       "ev": -1.46
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0,
       "ev": -15.02
      }
     ],
     "equityVsVillainRange": 0.224
    }
   },
   "raiseSplit": [
    1
   ],
   "meta": {
    "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
    "iterations": 600000,
    "exploitabilityMbb": 1,
    "stopReason": "iterations",
    "converged": false,
    "durationMs": 437,
    "rangeNote": "对手 3bet（对 BTN 2.50x 开池） · 范围收窄至全范围 8.7%（GTO 图谱基准 8.7%，其中等效平跟 —% · 结构修正 0.92 × 风格 ×1.00） · 实际 116 组合 / 1326 · 对手在 FLOP 开火（累计 1 枪：FLOP）→ 范围按该街牌力收窄至 116 组合",
    "actions": [
     {
      "type": "FOLD",
      "sizeBB": null,
      "label": "弃牌",
      "freq": 0,
      "ev": 0
     },
     {
      "type": "CALL",
      "sizeBB": 6.5,
      "label": "跟注 6.5 BB",
      "freq": 0.6298,
      "ev": 9.06
     },
     {
      "type": "RAISE",
      "sizeBB": 22,
      "label": "加注至 22.0 BB",
      "freq": 0.3702,
      "ev": 9
     }
    ]
   }
  },
  "p3_flop_ip_964": {
   "id": "p3_flop_ip_964",
   "title": "3bet 底池 · 低牌彩虹面（面对 1/3 底池下注）",
   "subtitle": "BTN 跟 BB 3bet · 翻牌 IP · 下注 7 BB",
   "note": "低牌面里 AA/KK 是超对，BB 的 3bet 范围并无太多 9x 大牌；听牌与中对子应对价格敏感，注意阻挡与后门潜力。",
   "board": [
    "9s",
    "6d",
    "4c"
   ],
   "positions": {
    "hero": "BTN",
    "villain": "BB"
   },
   "tableSize": 6,
   "stackBB": 100,
   "actions": [
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "RAISE_TO",
     "amountBB": 2.5
    },
    {
     "street": "PREFLOP",
     "actor": "BB",
     "type": "RAISE_TO",
     "amountBB": 9
    },
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "CALL",
     "amountBB": 6.5
    },
    {
     "street": "FLOP",
     "actor": "BB",
     "type": "BET",
     "amountBB": 7
    }
   ],
   "sizes": [
    0.5
   ],
   "pot": 25,
   "facingBet": 7,
   "options": [
    {
     "key": "fold",
     "label": "弃牌",
     "freqKey": "fold",
     "type": "FOLD"
    },
    {
     "key": "call",
     "label": "跟注 7.0 BB",
     "freqKey": "call",
     "type": "CALL"
    },
    {
     "key": "raise",
     "label": "加注至 23.0 BB",
     "freqKey": "raise",
     "type": "RAISE"
    }
   ],
   "grid": [
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     {
      "fold": 0,
      "call": 0.003,
      "raise": 0.997,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "3c3d",
       "3c3h",
       "3c3s",
       "3d3h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "4d4h",
       "4d4s",
       "4h4s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "5d4d",
       "5h4h",
       "5s4s"
      ]
     },
     {
      "fold": 0,
      "call": 0.003,
      "raise": 0.997,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "5c5d",
       "5c5h",
       "5c5s",
       "5d5h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "6c5c",
       "6h5h",
       "6s5s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "6c6h",
       "6c6s",
       "6h6s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "7c6c",
       "7h6h",
       "7s6s"
      ]
     },
     {
      "fold": 0,
      "call": 0.001,
      "raise": 0.999,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "7c7d",
       "7c7h",
       "7c7s",
       "7d7h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.002,
      "raise": 0.998,
      "main": "raise",
      "mix": false,
      "n": 4,
      "cards": [
       "8c7c",
       "8d7d",
       "8h7h",
       "8s7s"
      ]
     },
     {
      "fold": 0,
      "call": 0.001,
      "raise": 0.999,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "8c8d",
       "8c8h",
       "8c8s",
       "8d8h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "9c8c",
       "9d8d",
       "9h8h"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "9c9d",
       "9c9h",
       "9d9h"
      ]
     },
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.502,
      "raise": 0.498,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Tc8c",
       "Td8d",
       "Th8h",
       "Ts8s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Tc9c",
       "Td9d",
       "Th9h"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "TcTd",
       "TcTh",
       "TcTs",
       "TdTh"
      ]
     },
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Jc9c",
       "Jd9d",
       "Jh9h"
      ]
     },
     {
      "fold": 0,
      "call": 0.973,
      "raise": 0.027,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "JcTc",
       "JdTd",
       "JhTh",
       "JsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "JcJd",
       "JcJh",
       "JcJs",
       "JdJh"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0.982,
      "raise": 0.018,
      "main": "call",
      "mix": false,
      "n": 12,
      "cards": [
       "KcJd",
       "KcJh",
       "KcJs",
       "KdJc"
      ]
     },
     {
      "fold": 0,
      "call": 0.991,
      "raise": 0.009,
      "main": "call",
      "mix": false,
      "n": 12,
      "cards": [
       "AcJd",
       "AcJh",
       "AcJs",
       "AdJc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Qc9c",
       "Qd9d",
       "Qh9h"
      ]
     },
     {
      "fold": 0,
      "call": 0.947,
      "raise": 0.053,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "QcTc",
       "QdTd",
       "QhTh",
       "QsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0.947,
      "raise": 0.053,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "QcJc",
       "QdJd",
       "QhJh",
       "QsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "QcQd",
       "QcQh",
       "QcQs",
       "QdQh"
      ]
     },
     {
      "fold": 0,
      "call": 0.982,
      "raise": 0.018,
      "main": "call",
      "mix": false,
      "n": 12,
      "cards": [
       "KcQd",
       "KcQh",
       "KcQs",
       "KdQc"
      ]
     },
     {
      "fold": 0,
      "call": 0.825,
      "raise": 0.175,
      "main": "call",
      "mix": true,
      "n": 12,
      "cards": [
       "AcQd",
       "AcQh",
       "AcQs",
       "AdQc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Kc6c",
       "Kh6h",
       "Ks6s"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Kc8c",
       "Kd8d",
       "Kh8h",
       "Ks8s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Kc9c",
       "Kd9d",
       "Kh9h"
      ]
     },
     {
      "fold": 0,
      "call": 0.92,
      "raise": 0.08,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "KcTc",
       "KdTd",
       "KhTh",
       "KsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0.947,
      "raise": 0.053,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "KcJc",
       "KdJd",
       "KhJh",
       "KsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0.973,
      "raise": 0.027,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "KcQc",
       "KdQd",
       "KhQh",
       "KsQs"
      ]
     },
     null,
     null
    ],
    [
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac2c",
       "Ad2d",
       "Ah2h",
       "As2s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac3c",
       "Ad3d",
       "Ah3h",
       "As3s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ad4d",
       "Ah4h",
       "As4s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac5c",
       "Ad5d",
       "Ah5h",
       "As5s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac6c",
       "Ah6h",
       "As6s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac7c",
       "Ad7d",
       "Ah7h",
       "As7s"
      ]
     },
     {
      "fold": 0,
      "call": 0.947,
      "raise": 0.053,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac8c",
       "Ad8d",
       "Ah8h",
       "As8s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac9c",
       "Ad9d",
       "Ah9h"
      ]
     },
     {
      "fold": 0,
      "call": 0.947,
      "raise": 0.053,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "AcTc",
       "AdTd",
       "AhTh",
       "AsTs"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "AcJc",
       "AdJd",
       "AhJh",
       "AsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0.253,
      "raise": 0.747,
      "main": "raise",
      "mix": true,
      "n": 4,
      "cards": [
       "AcQc",
       "AdQd",
       "AhQh",
       "AsQs"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "AcAd",
       "AcAh",
       "AcAs",
       "AdAh"
      ]
     }
    ]
   ],
   "hands": {
    "44": {
     "cards": [
      "4d",
      "4h"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0,
       "ev": 18.92
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 1,
       "ev": 34.62
      }
     ],
     "equityVsVillainRange": 0.914
    },
    "66": {
     "cards": [
      "6c",
      "6h"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0,
       "ev": 19.41
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 1,
       "ev": 35.44
      }
     ],
     "equityVsVillainRange": 0.917
    },
    "99": {
     "cards": [
      "9c",
      "9d"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0,
       "ev": 21.7
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 1,
       "ev": 43.29
      }
     ],
     "equityVsVillainRange": 0.945
    },
    "AA": {
     "cards": [
      "Ac",
      "Ad"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0,
       "ev": 18.27
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 1,
       "ev": 34.51
      }
     ],
     "equityVsVillainRange": 0.859
    },
    "KK": {
     "cards": [
      "Kc",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.0205,
       "ev": 12.67
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0.9795,
       "ev": 18.47
      }
     ],
     "equityVsVillainRange": 0.755
    },
    "QQ": {
     "cards": [
      "Qc",
      "Qd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0071,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.901,
       "ev": 7.27
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0.0919,
       "ev": 3.84
      }
     ],
     "equityVsVillainRange": 0.653
    },
    "JJ": {
     "cards": [
      "Jc",
      "Jd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.1801,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.8198,
       "ev": 2.27
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0.0001,
       "ev": -12.14
      }
     ],
     "equityVsVillainRange": 0.579
    },
    "TT": {
     "cards": [
      "Tc",
      "Td"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.8282,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.1718,
       "ev": -2.36
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0,
       "ev": -16.71
      }
     ],
     "equityVsVillainRange": 0.523
    },
    "AKo": {
     "cards": [
      "Ac",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.6151,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.3849,
       "ev": -0.7
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0,
       "ev": -18.5
      }
     ],
     "equityVsVillainRange": 0.463
    },
    "AQs": {
     "cards": [
      "Ac",
      "Qc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.5156,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.4844,
       "ev": -0.09
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0,
       "ev": -17.85
      }
     ],
     "equityVsVillainRange": 0.338
    },
    "ATs": {
     "cards": [
      "Ac",
      "Tc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.7079,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.2921,
       "ev": -1.33
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0,
       "ev": -18.51
      }
     ],
     "equityVsVillainRange": 0.256
    },
    "76s": {
     "cards": [
      "7c",
      "6c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.3654,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.6346,
       "ev": 0.83
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0,
       "ev": -16.72
      }
     ],
     "equityVsVillainRange": 0.542
    },
    "87s": {
     "cards": [
      "8c",
      "7c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0516,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.9431,
       "ev": 4.36
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0.0053,
       "ev": -3.42
      }
     ],
     "equityVsVillainRange": 0.43
    },
    "T8s": {
     "cards": [
      "Tc",
      "8c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.4111,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.5889,
       "ev": 0.54
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0,
       "ev": -18.39
      }
     ],
     "equityVsVillainRange": 0.332
    },
    "QJs": {
     "cards": [
      "Qc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.7491,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.2509,
       "ev": -1.64
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0,
       "ev": -15.72
      }
     ],
     "equityVsVillainRange": 0.218
    },
    "K9s": {
     "cards": [
      "Kc",
      "9c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.3849,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 7.0 BB",
       "freq": 0.6151,
       "ev": 0.7
      },
      {
       "type": "RAISE",
       "label": "加注至 23.0 BB",
       "freq": 0,
       "ev": -17.83
      }
     ],
     "equityVsVillainRange": 0.598
    }
   },
   "raiseSplit": [
    1
   ],
   "meta": {
    "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
    "iterations": 600000,
    "exploitabilityMbb": 1.2,
    "stopReason": "iterations",
    "converged": false,
    "durationMs": 368,
    "rangeNote": "对手 3bet（对 BTN 2.50x 开池） · 范围收窄至全范围 8.7%（GTO 图谱基准 8.7%，其中等效平跟 —% · 结构修正 0.92 × 风格 ×1.00） · 实际 116 组合 / 1326 · 对手在 FLOP 开火（累计 1 枪：FLOP）→ 范围按该街牌力收窄至 116 组合",
    "actions": [
     {
      "type": "FOLD",
      "sizeBB": null,
      "label": "弃牌",
      "freq": 0,
      "ev": 0
     },
     {
      "type": "CALL",
      "sizeBB": 7,
      "label": "跟注 7.0 BB",
      "freq": 0.4919,
      "ev": 7.92
     },
     {
      "type": "RAISE",
      "sizeBB": 23,
      "label": "加注至 23.0 BB",
      "freq": 0.5081,
      "ev": 9.11
     }
    ]
   }
  },
  "p3_flop_ip_a52": {
   "id": "p3_flop_ip_a52",
   "title": "3bet 底池 · A 高干燥面（面对 1/3 底池下注）",
   "subtitle": "BTN 跟 BB 3bet · 翻牌 IP · 下注 6.5 BB",
   "note": "A 高面对 3bet 范围高度有利：BB 有大量 AK/AQ/A5s 等 A 牌，Hero 的 KK/QQ 面对持续下注只能按价格与踢脚精确取舍。",
   "board": [
    "Ah",
    "5s",
    "2d"
   ],
   "positions": {
    "hero": "BTN",
    "villain": "BB"
   },
   "tableSize": 6,
   "stackBB": 100,
   "actions": [
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "RAISE_TO",
     "amountBB": 2.5
    },
    {
     "street": "PREFLOP",
     "actor": "BB",
     "type": "RAISE_TO",
     "amountBB": 9
    },
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "CALL",
     "amountBB": 6.5
    },
    {
     "street": "FLOP",
     "actor": "BB",
     "type": "BET",
     "amountBB": 6.5
    }
   ],
   "sizes": [
    0.5
   ],
   "pot": 24.5,
   "facingBet": 6.5,
   "options": [
    {
     "key": "fold",
     "label": "弃牌",
     "freqKey": "fold",
     "type": "FOLD"
    },
    {
     "key": "call",
     "label": "跟注 6.5 BB",
     "freqKey": "call",
     "type": "CALL"
    },
    {
     "key": "raise",
     "label": "加注至 22.0 BB",
     "freqKey": "raise",
     "type": "RAISE"
    }
   ],
   "grid": [
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     {
      "fold": 0,
      "call": 0.678,
      "raise": 0.322,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "3c3d",
       "3c3h",
       "3c3s",
       "3d3h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0.672,
      "raise": 0.328,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "4c4d",
       "4c4h",
       "4c4s",
       "4d4h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0.657,
      "raise": 0.343,
      "main": "call",
      "mix": true,
      "n": 3,
      "cards": [
       "5c4c",
       "5d4d",
       "5h4h"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "5c5d",
       "5c5h",
       "5d5h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.678,
      "raise": 0.322,
      "main": "call",
      "mix": true,
      "n": 3,
      "cards": [
       "6c5c",
       "6d5d",
       "6h5h"
      ]
     },
     {
      "fold": 0,
      "call": 0.948,
      "raise": 0.052,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "6c6d",
       "6c6h",
       "6c6s",
       "6d6h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.832,
      "raise": 0.168,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "7c6c",
       "7d6d",
       "7h6h",
       "7s6s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "7c7d",
       "7c7h",
       "7c7s",
       "7d7h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.832,
      "raise": 0.168,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "8c7c",
       "8d7d",
       "8h7h",
       "8s7s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "8c8d",
       "8c8h",
       "8c8s",
       "8d8h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.832,
      "raise": 0.168,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "9c8c",
       "9d8d",
       "9h8h",
       "9s8s"
      ]
     },
     {
      "fold": 0,
      "call": 0.896,
      "raise": 0.104,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "9c9d",
       "9c9h",
       "9c9s",
       "9d9h"
      ]
     },
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.888,
      "raise": 0.112,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Tc8c",
       "Td8d",
       "Th8h",
       "Ts8s"
      ]
     },
     {
      "fold": 0,
      "call": 0.888,
      "raise": 0.112,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Tc9c",
       "Td9d",
       "Th9h",
       "Ts9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.662,
      "raise": 0.338,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "TcTd",
       "TcTh",
       "TcTs",
       "TdTh"
      ]
     },
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.832,
      "raise": 0.168,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Jc9c",
       "Jd9d",
       "Jh9h",
       "Js9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.944,
      "raise": 0.056,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "JcTc",
       "JdTd",
       "JhTh",
       "JsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0.657,
      "raise": 0.343,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "JcJd",
       "JcJh",
       "JcJs",
       "JdJh"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 12,
      "cards": [
       "KcJd",
       "KcJh",
       "KcJs",
       "KdJc"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 9,
      "cards": [
       "AcJd",
       "AcJh",
       "AcJs",
       "AdJc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.944,
      "raise": 0.056,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Qc9c",
       "Qd9d",
       "Qh9h",
       "Qs9s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "QcTc",
       "QdTd",
       "QhTh",
       "QsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0.944,
      "raise": 0.056,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "QcJc",
       "QdJd",
       "QhJh",
       "QsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0.11,
      "raise": 0.89,
      "main": "raise",
      "mix": true,
      "n": 6,
      "cards": [
       "QcQd",
       "QcQh",
       "QcQs",
       "QdQh"
      ]
     },
     {
      "fold": 0,
      "call": 0.948,
      "raise": 0.052,
      "main": "call",
      "mix": false,
      "n": 12,
      "cards": [
       "KcQd",
       "KcQh",
       "KcQs",
       "KdQc"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 9,
      "cards": [
       "AcQd",
       "AcQh",
       "AcQs",
       "AdQc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Kc6c",
       "Kd6d",
       "Kh6h",
       "Ks6s"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0.944,
      "raise": 0.056,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Kc8c",
       "Kd8d",
       "Kh8h",
       "Ks8s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Kc9c",
       "Kd9d",
       "Kh9h",
       "Ks9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.922,
      "raise": 0.078,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "KcTc",
       "KdTd",
       "KhTh",
       "KsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0.922,
      "raise": 0.078,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "KcJc",
       "KdJd",
       "KhJh",
       "KsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0.71,
      "raise": 0.29,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "KcQc",
       "KdQd",
       "KhQh",
       "KsQs"
      ]
     },
     null,
     null
    ],
    [
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 2,
      "cards": [
       "Ac2c",
       "As2s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac3c",
       "Ad3d",
       "As3s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac4c",
       "Ad4d",
       "As4s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 2,
      "cards": [
       "Ac5c",
       "Ad5d"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac6c",
       "Ad6d",
       "As6s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac7c",
       "Ad7d",
       "As7s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac8c",
       "Ad8d",
       "As8s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac9c",
       "Ad9d",
       "As9s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "AcTc",
       "AdTd",
       "AsTs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "AcJc",
       "AdJd",
       "AsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "AcQc",
       "AdQd",
       "AsQs"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "AcAd",
       "AcAs",
       "AdAs"
      ]
     }
    ]
   ],
   "hands": {
    "AA": {
     "cards": [
      "Ac",
      "Ad"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0,
       "ev": 23.98
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 1,
       "ev": 42.22
      }
     ],
     "equityVsVillainRange": 0.972
    },
    "AKs": {
     "cards": [
      "Ac",
      "Kc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0009,
       "ev": 18.6
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.9991,
       "ev": 29.04
      }
     ],
     "equityVsVillainRange": 0.81
    },
    "AKo": {
     "cards": [
      "Ac",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0005,
       "ev": 18.01
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.9995,
       "ev": 29.36
      }
     ],
     "equityVsVillainRange": 0.802
    },
    "AQs": {
     "cards": [
      "Ac",
      "Qc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0643,
       "ev": 14.99
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.9357,
       "ev": 19
      }
     ],
     "equityVsVillainRange": 0.714
    },
    "AJo": {
     "cards": [
      "Ac",
      "Jd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0001,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.7118,
       "ev": 13.09
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.2881,
       "ev": 11.74
      }
     ],
     "equityVsVillainRange": 0.651
    },
    "ATs": {
     "cards": [
      "Ac",
      "Tc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0003,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.549,
       "ev": 11.26
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.4507,
       "ev": 10.97
      }
     ],
     "equityVsVillainRange": 0.632
    },
    "A5s": {
     "cards": [
      "Ac",
      "5c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0001,
       "ev": 20.24
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.9999,
       "ev": 33.5
      }
     ],
     "equityVsVillainRange": 0.853
    },
    "A2s": {
     "cards": [
      "Ac",
      "2c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0005,
       "ev": 17.96
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.9995,
       "ev": 29.33
      }
     ],
     "equityVsVillainRange": 0.805
    },
    "KK": {
     "cards": [
      "Kc",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0029,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.954,
       "ev": 8.69
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.0431,
       "ev": 4.04
      }
     ],
     "equityVsVillainRange": 0.519
    },
    "QQ": {
     "cards": [
      "Qc",
      "Qd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0191,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.9644,
       "ev": 5.88
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.0165,
       "ev": -0.22
      }
     ],
     "equityVsVillainRange": 0.452
    },
    "JJ": {
     "cards": [
      "Jc",
      "Jd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.1668,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.8308,
       "ev": 2.41
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.0024,
       "ev": -6.36
      }
     ],
     "equityVsVillainRange": 0.356
    },
    "TT": {
     "cards": [
      "Tc",
      "Td"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.6268,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.3731,
       "ev": -0.78
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.0001,
       "ev": -12.7
      }
     ],
     "equityVsVillainRange": 0.277
    },
    "KQs": {
     "cards": [
      "Kc",
      "Qc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.8056,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.1943,
       "ev": -2.13
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.0001,
       "ev": -13.91
      }
     ],
     "equityVsVillainRange": 0.19
    },
    "QJs": {
     "cards": [
      "Qc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9055,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0945,
       "ev": -3.39
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0,
       "ev": -16.8
      }
     ],
     "equityVsVillainRange": 0.166
    },
    "76s": {
     "cards": [
      "7c",
      "6c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9466,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.0534,
       "ev": -4.31
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0,
       "ev": -19.5
      }
     ],
     "equityVsVillainRange": 0.079
    },
    "54s": {
     "cards": [
      "5c",
      "4c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0769,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 6.5 BB",
       "freq": 0.9211,
       "ev": 3.72
      },
      {
       "type": "RAISE",
       "label": "加注至 22.0 BB",
       "freq": 0.002,
       "ev": -5.47
      }
     ],
     "equityVsVillainRange": 0.341
    }
   },
   "raiseSplit": [
    1
   ],
   "meta": {
    "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
    "iterations": 600000,
    "exploitabilityMbb": 2.7,
    "stopReason": "iterations",
    "converged": false,
    "durationMs": 377,
    "rangeNote": "对手 3bet（对 BTN 2.50x 开池） · 范围收窄至全范围 8.7%（GTO 图谱基准 8.7%，其中等效平跟 —% · 结构修正 0.92 × 风格 ×1.00） · 实际 116 组合 / 1326 · 对手在 FLOP 开火（累计 1 枪：FLOP）→ 范围按该街牌力收窄至 116 组合",
    "actions": [
     {
      "type": "FOLD",
      "sizeBB": null,
      "label": "弃牌",
      "freq": 0,
      "ev": 0
     },
     {
      "type": "CALL",
      "sizeBB": 6.5,
      "label": "跟注 6.5 BB",
      "freq": 0.615,
      "ev": 7.17
     },
     {
      "type": "RAISE",
      "sizeBB": 22,
      "label": "加注至 22.0 BB",
      "freq": 0.385,
      "ev": 7.43
     }
    ]
   }
  },
  "p3_turn_ip_k72t": {
   "id": "p3_turn_ip_k72t",
   "title": "3bet 底池 · K 高面转牌（面对半池第二枪）",
   "subtitle": "BTN 跟 BB 3bet · 翻牌跟注 · 转牌下注 16 BB",
   "note": "转牌 T 改善了顺子听牌与两对组合；BB 过牌-跟注后转牌主动领打，价值/诈唬结构明显收窄，薄顶对与听牌要重算赔率。",
   "board": [
    "Kh",
    "7s",
    "2c",
    "Ts"
   ],
   "positions": {
    "hero": "BTN",
    "villain": "BB"
   },
   "tableSize": 6,
   "stackBB": 100,
   "actions": [
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "RAISE_TO",
     "amountBB": 2.5
    },
    {
     "street": "PREFLOP",
     "actor": "BB",
     "type": "RAISE_TO",
     "amountBB": 9
    },
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "CALL",
     "amountBB": 6.5
    },
    {
     "street": "FLOP",
     "actor": "BB",
     "type": "CHECK"
    },
    {
     "street": "FLOP",
     "actor": "BTN",
     "type": "BET",
     "amountBB": 6.5
    },
    {
     "street": "FLOP",
     "actor": "BB",
     "type": "CALL",
     "amountBB": 6.5
    },
    {
     "street": "TURN",
     "actor": "BB",
     "type": "BET",
     "amountBB": 16
    }
   ],
   "sizes": [
    0.5
   ],
   "pot": 47,
   "facingBet": 16,
   "options": [
    {
     "key": "fold",
     "label": "弃牌",
     "freqKey": "fold",
     "type": "FOLD"
    },
    {
     "key": "call",
     "label": "跟注 16.0 BB",
     "freqKey": "call",
     "type": "CALL"
    },
    {
     "key": "raise",
     "label": "加注至 47.5 BB",
     "freqKey": "raise",
     "type": "RAISE"
    },
    {
     "key": "raise",
     "label": "全下 84.5 BB",
     "freqKey": "raise",
     "type": "ALLIN"
    }
   ],
   "grid": [
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "3c3d",
       "3c3h",
       "3c3s",
       "3d3h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0.833,
      "raise": 0.167,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "4c4d",
       "4c4h",
       "4c4s",
       "4d4h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0.96,
      "raise": 0.04,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "5c4c",
       "5d4d",
       "5h4h",
       "5s4s"
      ]
     },
     {
      "fold": 0,
      "call": 0.667,
      "raise": 0.333,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "5c5d",
       "5c5h",
       "5c5s",
       "5d5h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.96,
      "raise": 0.04,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "6c5c",
       "6d5d",
       "6h5h",
       "6s5s"
      ]
     },
     {
      "fold": 0,
      "call": 0.833,
      "raise": 0.167,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "6c6d",
       "6c6h",
       "6c6s",
       "6d6h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "7c6c",
       "7d6d",
       "7h6h"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "7c7d",
       "7c7h",
       "7d7h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "8c7c",
       "8d7d",
       "8h7h"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "8c8d",
       "8c8h",
       "8c8s",
       "8d8h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.67,
      "raise": 0.33,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "9c8c",
       "9d8d",
       "9h8h",
       "9s8s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "9c9d",
       "9c9h",
       "9c9s",
       "9d9h"
      ]
     },
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "Tc8c",
       "Td8d",
       "Th8h"
      ]
     },
     {
      "fold": 0,
      "call": 0.667,
      "raise": 0.333,
      "main": "call",
      "mix": true,
      "n": 3,
      "cards": [
       "Tc9c",
       "Td9d",
       "Th9h"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "TcTd",
       "TcTh",
       "TdTh"
      ]
     },
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.46,
      "raise": 0.54,
      "main": "raise",
      "mix": true,
      "n": 4,
      "cards": [
       "Jc9c",
       "Jd9d",
       "Jh9h",
       "Js9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.333,
      "raise": 0.667,
      "main": "raise",
      "mix": true,
      "n": 3,
      "cards": [
       "JcTc",
       "JdTd",
       "JhTh"
      ]
     },
     {
      "fold": 0,
      "call": 0.833,
      "raise": 0.167,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "JcJd",
       "JcJh",
       "JcJs",
       "JdJh"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 9,
      "cards": [
       "KcJd",
       "KcJh",
       "KcJs",
       "KdJc"
      ]
     },
     {
      "fold": 0,
      "call": 0.56,
      "raise": 0.44,
      "main": "call",
      "mix": true,
      "n": 12,
      "cards": [
       "AcJd",
       "AcJh",
       "AcJs",
       "AdJc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.67,
      "raise": 0.33,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Qc9c",
       "Qd9d",
       "Qh9h",
       "Qs9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.667,
      "raise": 0.333,
      "main": "call",
      "mix": true,
      "n": 3,
      "cards": [
       "QcTc",
       "QdTd",
       "QhTh"
      ]
     },
     {
      "fold": 0,
      "call": 0.25,
      "raise": 0.75,
      "main": "raise",
      "mix": true,
      "n": 4,
      "cards": [
       "QcJc",
       "QdJd",
       "QhJh",
       "QsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0.167,
      "raise": 0.833,
      "main": "raise",
      "mix": true,
      "n": 6,
      "cards": [
       "QcQd",
       "QcQh",
       "QcQs",
       "QdQh"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 9,
      "cards": [
       "KcQd",
       "KcQh",
       "KcQs",
       "KdQc"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 12,
      "cards": [
       "AcQd",
       "AcQh",
       "AcQs",
       "AdQc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Kc6c",
       "Kd6d",
       "Ks6s"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Kc8c",
       "Kd8d",
       "Ks8s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Kc9c",
       "Kd9d",
       "Ks9s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 2,
      "cards": [
       "KcTc",
       "KdTd"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "KcJc",
       "KdJd",
       "KsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "KcQc",
       "KdQd",
       "KsQs"
      ]
     },
     null,
     null
    ],
    [
     {
      "fold": 0,
      "call": 0.667,
      "raise": 0.333,
      "main": "call",
      "mix": true,
      "n": 3,
      "cards": [
       "Ad2d",
       "Ah2h",
       "As2s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac3c",
       "Ad3d",
       "Ah3h",
       "As3s"
      ]
     },
     {
      "fold": 0,
      "call": 0.75,
      "raise": 0.25,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Ac4c",
       "Ad4d",
       "Ah4h",
       "As4s"
      ]
     },
     {
      "fold": 0,
      "call": 0.75,
      "raise": 0.25,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Ac5c",
       "Ad5d",
       "Ah5h",
       "As5s"
      ]
     },
     {
      "fold": 0,
      "call": 0.96,
      "raise": 0.04,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac6c",
       "Ad6d",
       "Ah6h",
       "As6s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac7c",
       "Ad7d",
       "Ah7h"
      ]
     },
     {
      "fold": 0,
      "call": 0.67,
      "raise": 0.33,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "Ac8c",
       "Ad8d",
       "Ah8h",
       "As8s"
      ]
     },
     {
      "fold": 0,
      "call": 0.96,
      "raise": 0.04,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac9c",
       "Ad9d",
       "Ah9h",
       "As9s"
      ]
     },
     {
      "fold": 0,
      "call": 0.333,
      "raise": 0.667,
      "main": "raise",
      "mix": true,
      "n": 3,
      "cards": [
       "AcTc",
       "AdTd",
       "AhTh"
      ]
     },
     {
      "fold": 0,
      "call": 0.71,
      "raise": 0.29,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "AcJc",
       "AdJd",
       "AhJh",
       "AsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0.75,
      "raise": 0.25,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "AcQc",
       "AdQd",
       "AhQh",
       "AsQs"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "AcAd",
       "AcAh",
       "AcAs",
       "AdAh"
      ]
     }
    ]
   ],
   "hands": {
    "22": {
     "cards": [
      "2d",
      "2h"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0,
       "ev": 29.99
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0.8503,
       "ev": 56.61
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0.1497,
       "ev": 54.01
      }
     ],
     "equityVsVillainRange": 0.871
    },
    "77": {
     "cards": [
      "7c",
      "7d"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0,
       "ev": 29.99
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0.0834,
       "ev": 56.46
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0.9166,
       "ev": 60.05
      }
     ],
     "equityVsVillainRange": 0.865
    },
    "AA": {
     "cards": [
      "Ac",
      "Ad"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.3153,
       "ev": 15.82
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0.5838,
       "ev": 16.75
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0.1009,
       "ev": 14.11
      }
     ],
     "equityVsVillainRange": 0.81
    },
    "KK": {
     "cards": [
      "Kc",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0,
       "ev": 43
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0.0119,
       "ev": 92.78
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0.9881,
       "ev": 99.41
      }
     ],
     "equityVsVillainRange": 0.949
    },
    "QQ": {
     "cards": [
      "Qc",
      "Qd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9975,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.0025,
       "ev": -8.96
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -31.51
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -57.67
      }
     ],
     "equityVsVillainRange": 0.541
    },
    "JJ": {
     "cards": [
      "Jc",
      "Jd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9971,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.0029,
       "ev": -8.74
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -31.83
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -57.03
      }
     ],
     "equityVsVillainRange": 0.487
    },
    "AKs": {
     "cards": [
      "Ac",
      "Kc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.2091,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.7909,
       "ev": 2
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -18.5
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -25.78
      }
     ],
     "equityVsVillainRange": 0.765
    },
    "AKo": {
     "cards": [
      "Ac",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.2074,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.7926,
       "ev": 2.01
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -20.55
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -26.28
      }
     ],
     "equityVsVillainRange": 0.772
    },
    "KQs": {
     "cards": [
      "Kc",
      "Qc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9813,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.0187,
       "ev": -5.94
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -34.09
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -48.65
      }
     ],
     "equityVsVillainRange": 0.661
    },
    "KJs": {
     "cards": [
      "Kc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9721,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.0279,
       "ev": -5.33
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -34.06
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -48.2
      }
     ],
     "equityVsVillainRange": 0.676
    },
    "KTs": {
     "cards": [
      "Kc",
      "Tc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0,
       "ev": 29.65
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0.9119,
       "ev": 61.97
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0.0881,
       "ev": 58.46
      }
     ],
     "equityVsVillainRange": 0.886
    },
    "K9s": {
     "cards": [
      "Kc",
      "9c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9701,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.0299,
       "ev": -5.22
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -34.12
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -49.63
      }
     ],
     "equityVsVillainRange": 0.647
    },
    "A5s": {
     "cards": [
      "Ac",
      "5c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9999,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.0001,
       "ev": -14.83
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -44.91
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -74.07
      }
     ],
     "equityVsVillainRange": 0.134
    },
    "TT": {
     "cards": [
      "Tc",
      "Td"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0,
       "ev": 35.43
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0.0299,
       "ev": 73.59
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0.9701,
       "ev": 78.81
      }
     ],
     "equityVsVillainRange": 0.902
    },
    "QJs": {
     "cards": [
      "Qc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9771,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.0229,
       "ev": -5.63
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -40.11
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -42.55
      }
     ],
     "equityVsVillainRange": 0.255
    },
    "AJo": {
     "cards": [
      "Ac",
      "Jd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.998,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 16.0 BB",
       "freq": 0.002,
       "ev": -9.34
      },
      {
       "type": "RAISE",
       "label": "加注至 47.5 BB",
       "freq": 0,
       "ev": -41.25
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -56.52
      }
     ],
     "equityVsVillainRange": 0.242
    }
   },
   "raiseSplit": [
    0.6142267540665209,
    0.385773245933479
   ],
   "meta": {
    "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
    "iterations": 2000000,
    "exploitabilityMbb": 4.2,
    "stopReason": "iterations",
    "converged": false,
    "durationMs": 1430,
    "rangeNote": "对手 3bet（对 BTN 2.50x 开池） · 范围收窄至全范围 8.7%（GTO 图谱基准 8.7%，其中等效平跟 —% · 结构修正 0.92 × 风格 ×1.00） · 实际 116 组合 / 1326 · 对手在 TURN 开火（累计 1 枪：TURN）→ 范围按该街牌力收窄至 116 组合",
    "actions": [
     {
      "type": "FOLD",
      "sizeBB": null,
      "label": "弃牌",
      "freq": 0,
      "ev": 0
     },
     {
      "type": "CALL",
      "sizeBB": 16,
      "label": "跟注 16.0 BB",
      "freq": 0.5881,
      "ev": 15.79
     },
     {
      "type": "RAISE",
      "sizeBB": 47.5,
      "label": "加注至 47.5 BB",
      "freq": 0.253,
      "ev": 15.07
     },
     {
      "type": "ALLIN",
      "sizeBB": 84.5,
      "label": "全下 84.5 BB",
      "freq": 0.1589,
      "ev": 12.83
     }
    ]
   }
  },
  "p3_river_ip_k72t3": {
   "id": "p3_river_ip_k72t3",
   "title": "3bet 底池 · K 高面河牌（面对大注）",
   "subtitle": "BTN 跟 BB 3bet · 过牌到河牌 · BB 下注 30 BB",
   "note": "河牌大注要求按抓诈门槛（需胜率 ≈ facing/(pot+facing)）判断：单层顶对与弱两对面对价值/诈唬极化范围时差异显著。",
   "board": [
    "Kh",
    "7s",
    "2c",
    "Ts",
    "3d"
   ],
   "positions": {
    "hero": "BTN",
    "villain": "BB"
   },
   "tableSize": 6,
   "stackBB": 100,
   "actions": [
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "RAISE_TO",
     "amountBB": 2.5
    },
    {
     "street": "PREFLOP",
     "actor": "BB",
     "type": "RAISE_TO",
     "amountBB": 9
    },
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "CALL",
     "amountBB": 6.5
    },
    {
     "street": "FLOP",
     "actor": "BB",
     "type": "CHECK"
    },
    {
     "street": "FLOP",
     "actor": "BTN",
     "type": "BET",
     "amountBB": 6.5
    },
    {
     "street": "FLOP",
     "actor": "BB",
     "type": "CALL",
     "amountBB": 6.5
    },
    {
     "street": "TURN",
     "actor": "BB",
     "type": "CHECK"
    },
    {
     "street": "TURN",
     "actor": "BTN",
     "type": "CHECK"
    },
    {
     "street": "RIVER",
     "actor": "BB",
     "type": "BET",
     "amountBB": 30
    }
   ],
   "sizes": [
    0.5
   ],
   "pot": 61,
   "facingBet": 30,
   "options": [
    {
     "key": "fold",
     "label": "弃牌",
     "freqKey": "fold",
     "type": "FOLD"
    },
    {
     "key": "call",
     "label": "跟注 30.0 BB",
     "freqKey": "call",
     "type": "CALL"
    },
    {
     "key": "raise",
     "label": "全下 84.5 BB",
     "freqKey": "raise",
     "type": "ALLIN"
    }
   ],
   "grid": [
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "3c3h",
       "3c3s",
       "3h3s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "4c4d",
       "4c4h",
       "4c4s",
       "4d4h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0.694,
      "call": 0,
      "raise": 0.306,
      "main": "fold",
      "mix": true,
      "n": 4,
      "cards": [
       "5c4c",
       "5d4d",
       "5h4h",
       "5s4s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "5c5d",
       "5c5h",
       "5c5s",
       "5d5h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     {
      "fold": 0.694,
      "call": 0,
      "raise": 0.306,
      "main": "fold",
      "mix": true,
      "n": 4,
      "cards": [
       "6c5c",
       "6d5d",
       "6h5h",
       "6s5s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "6c6d",
       "6c6h",
       "6c6s",
       "6d6h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "7c6c",
       "7d6d",
       "7h6h"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "7c7d",
       "7c7h",
       "7d7h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "8c7c",
       "8d7d",
       "8h7h"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "8c8d",
       "8c8h",
       "8c8s",
       "8d8h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0.694,
      "call": 0,
      "raise": 0.306,
      "main": "fold",
      "mix": true,
      "n": 4,
      "cards": [
       "9c8c",
       "9d8d",
       "9h8h",
       "9s8s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "9c9d",
       "9c9h",
       "9c9s",
       "9d9h"
      ]
     },
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "Tc8c",
       "Td8d",
       "Th8h"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "Tc9c",
       "Td9d",
       "Th9h"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "TcTd",
       "TcTh",
       "TdTh"
      ]
     },
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0.694,
      "call": 0,
      "raise": 0.306,
      "main": "fold",
      "mix": true,
      "n": 4,
      "cards": [
       "Jc9c",
       "Jd9d",
       "Jh9h",
       "Js9s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "JcTc",
       "JdTd",
       "JhTh"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "JcJd",
       "JcJh",
       "JcJs",
       "JdJh"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0.995,
      "raise": 0.005,
      "main": "call",
      "mix": false,
      "n": 9,
      "cards": [
       "KcJd",
       "KcJh",
       "KcJs",
       "KdJc"
      ]
     },
     {
      "fold": 0.994,
      "call": 0,
      "raise": 0.006,
      "main": "fold",
      "mix": false,
      "n": 12,
      "cards": [
       "AcJd",
       "AcJh",
       "AcJs",
       "AdJc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0.694,
      "call": 0,
      "raise": 0.306,
      "main": "fold",
      "mix": true,
      "n": 4,
      "cards": [
       "Qc9c",
       "Qd9d",
       "Qh9h",
       "Qs9s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "QcTc",
       "QdTd",
       "QhTh"
      ]
     },
     {
      "fold": 0.961,
      "call": 0,
      "raise": 0.039,
      "main": "fold",
      "mix": false,
      "n": 4,
      "cards": [
       "QcJc",
       "QdJd",
       "QhJh",
       "QsJs"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 6,
      "cards": [
       "QcQd",
       "QcQh",
       "QcQs",
       "QdQh"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 9,
      "cards": [
       "KcQd",
       "KcQh",
       "KcQs",
       "KdQc"
      ]
     },
     {
      "fold": 0,
      "call": 0.998,
      "raise": 0.002,
      "main": "call",
      "mix": false,
      "n": 12,
      "cards": [
       "AcQd",
       "AcQh",
       "AcQs",
       "AdQc"
      ]
     }
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.663,
      "raise": 0.337,
      "main": "call",
      "mix": true,
      "n": 3,
      "cards": [
       "Kc6c",
       "Kd6d",
       "Ks6s"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0.663,
      "raise": 0.337,
      "main": "call",
      "mix": true,
      "n": 3,
      "cards": [
       "Kc8c",
       "Kd8d",
       "Ks8s"
      ]
     },
     {
      "fold": 0,
      "call": 0.995,
      "raise": 0.005,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "Kc9c",
       "Kd9d",
       "Ks9s"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 2,
      "cards": [
       "KcTc",
       "KdTd"
      ]
     },
     {
      "fold": 0,
      "call": 0.995,
      "raise": 0.005,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "KcJc",
       "KdJd",
       "KsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0.998,
      "raise": 0.002,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "KcQc",
       "KdQd",
       "KsQs"
      ]
     },
     null,
     null
    ],
    [
     {
      "fold": 0,
      "call": 0.998,
      "raise": 0.002,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "Ad2d",
       "Ah2h",
       "As2s"
      ]
     },
     {
      "fold": 0,
      "call": 0.999,
      "raise": 0.001,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac3c",
       "Ah3h",
       "As3s"
      ]
     },
     {
      "fold": 0.961,
      "call": 0,
      "raise": 0.039,
      "main": "fold",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac4c",
       "Ad4d",
       "Ah4h",
       "As4s"
      ]
     },
     {
      "fold": 0.961,
      "call": 0,
      "raise": 0.039,
      "main": "fold",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac5c",
       "Ad5d",
       "Ah5h",
       "As5s"
      ]
     },
     {
      "fold": 0.961,
      "call": 0,
      "raise": 0.039,
      "main": "fold",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac6c",
       "Ad6d",
       "Ah6h",
       "As6s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac7c",
       "Ad7d",
       "Ah7h"
      ]
     },
     {
      "fold": 0.961,
      "call": 0,
      "raise": 0.039,
      "main": "fold",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac8c",
       "Ad8d",
       "Ah8h",
       "As8s"
      ]
     },
     {
      "fold": 0.994,
      "call": 0,
      "raise": 0.006,
      "main": "fold",
      "mix": false,
      "n": 4,
      "cards": [
       "Ac9c",
       "Ad9d",
       "Ah9h",
       "As9s"
      ]
     },
     {
      "fold": 0,
      "call": 1,
      "raise": 0,
      "main": "call",
      "mix": false,
      "n": 3,
      "cards": [
       "AcTc",
       "AdTd",
       "AhTh"
      ]
     },
     {
      "fold": 0.994,
      "call": 0,
      "raise": 0.006,
      "main": "fold",
      "mix": false,
      "n": 4,
      "cards": [
       "AcJc",
       "AdJd",
       "AhJh",
       "AsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0.998,
      "raise": 0.002,
      "main": "call",
      "mix": false,
      "n": 4,
      "cards": [
       "AcQc",
       "AdQd",
       "AhQh",
       "AsQs"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "AcAd",
       "AcAh",
       "AcAs",
       "AdAh"
      ]
     }
    ]
   ],
   "hands": {
    "22": {
     "cards": [
      "2d",
      "2h"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0,
       "ev": 45.83
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 1,
       "ev": 61.04
      }
     ],
     "equityVsVillainRange": 0.939
    },
    "77": {
     "cards": [
      "7c",
      "7d"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0,
       "ev": 45.83
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 1,
       "ev": 61.04
      }
     ],
     "equityVsVillainRange": 0.938
    },
    "AA": {
     "cards": [
      "Ac",
      "Ad"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.5953,
       "ev": 29.87
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0.4047,
       "ev": 29.29
      }
     ],
     "equityVsVillainRange": 0.911
    },
    "KK": {
     "cards": [
      "Kc",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0,
       "ev": 61
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 1,
       "ev": 97.71
      }
     ],
     "equityVsVillainRange": 1
    },
    "AKs": {
     "cards": [
      "Ac",
      "Kc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0002,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.9998,
       "ev": 13.11
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -7.55
      }
     ],
     "equityVsVillainRange": 0.873
    },
    "AKo": {
     "cards": [
      "Ac",
      "Kd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.0002,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.9998,
       "ev": 13.11
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -7.55
      }
     ],
     "equityVsVillainRange": 0.873
    },
    "KQs": {
     "cards": [
      "Kc",
      "Qc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.4447,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.5553,
       "ev": 0.33
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -36.61
      }
     ],
     "equityVsVillainRange": 0.788
    },
    "KJs": {
     "cards": [
      "Kc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.4447,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.5553,
       "ev": 0.33
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -36.61
      }
     ],
     "equityVsVillainRange": 0.795
    },
    "KTs": {
     "cards": [
      "Kc",
      "Tc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0,
       "ev": 53.42
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 1,
       "ev": 81.23
      }
     ],
     "equityVsVillainRange": 0.978
    },
    "K9s": {
     "cards": [
      "Kc",
      "9c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.4447,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.5553,
       "ev": 0.33
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -36.61
      }
     ],
     "equityVsVillainRange": 0.795
    },
    "QQ": {
     "cards": [
      "Qc",
      "Qd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9588,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.0412,
       "ev": -4.72
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -50.07
      }
     ],
     "equityVsVillainRange": 0.649
    },
    "JJ": {
     "cards": [
      "Jc",
      "Jd"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9588,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.0412,
       "ev": -4.72
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -50.07
      }
     ],
     "equityVsVillainRange": 0.608
    },
    "A3s": {
     "cards": [
      "Ac",
      "3c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9955,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.0045,
       "ev": -8.09
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -55.13
      }
     ],
     "equityVsVillainRange": 0.43
    },
    "T3s": {
     "cards": [
      "Tc",
      "3c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0,
       "ev": 49.97
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 1,
       "ev": 70.77
      }
     ],
     "equityVsVillainRange": 0.959
    },
    "87s": {
     "cards": [
      "8c",
      "7c"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 0.9588,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0.0412,
       "ev": -4.72
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -50.07
      }
     ],
     "equityVsVillainRange": 0.495
    },
    "QJs": {
     "cards": [
      "Qc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "FOLD",
       "label": "弃牌",
       "freq": 1,
       "ev": 0
      },
      {
       "type": "CALL",
       "label": "跟注 30.0 BB",
       "freq": 0,
       "ev": -24.94
      },
      {
       "type": "ALLIN",
       "label": "全下 84.5 BB",
       "freq": 0,
       "ev": -55.62
      }
     ],
     "equityVsVillainRange": 0.135
    }
   },
   "raiseSplit": [
    1
   ],
   "meta": {
    "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
    "iterations": 2000000,
    "exploitabilityMbb": 5.6,
    "stopReason": "iterations",
    "converged": false,
    "durationMs": 876,
    "rangeNote": "对手 3bet（对 BTN 2.50x 开池） · 范围收窄至全范围 8.7%（GTO 图谱基准 8.7%，其中等效平跟 —% · 结构修正 0.92 × 风格 ×1.00） · 实际 116 组合 / 1326 · 对手在 RIVER 开火（累计 1 枪：RIVER）→ 范围按该街牌力收窄至 116 组合",
    "actions": [
     {
      "type": "FOLD",
      "sizeBB": null,
      "label": "弃牌",
      "freq": 0.2676,
      "ev": 0
     },
     {
      "type": "CALL",
      "sizeBB": 30,
      "label": "跟注 30.0 BB",
      "freq": 0.6002,
      "ev": 13.22
     },
     {
      "type": "ALLIN",
      "sizeBB": 84.5,
      "label": "全下 84.5 BB",
      "freq": 0.1322,
      "ev": 17.65
     }
    ]
   }
  },
  "p3_flop_oop_a73": {
   "id": "p3_flop_oop_a73",
   "title": "3bet 底池 · A 高面先手方（OOP 过牌还是下注）",
   "subtitle": "BB 3bet 后 OOP 先动 · 过牌 / 下注 6.5 BB",
   "note": "3bet 方在 A 高面拥有范围与坚果优势，但对手跟 3bet 后同样有大量 Ax；OOP 需要用下注频率与尺度控制底池。",
   "board": [
    "Ah",
    "7s",
    "3c"
   ],
   "positions": {
    "hero": "BB",
    "villain": "BTN"
   },
   "tableSize": 6,
   "stackBB": 100,
   "actions": [
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "RAISE_TO",
     "amountBB": 2.5
    },
    {
     "street": "PREFLOP",
     "actor": "BB",
     "type": "RAISE_TO",
     "amountBB": 9
    },
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "CALL",
     "amountBB": 6.5
    }
   ],
   "sizes": [
    0.5
   ],
   "pot": 18,
   "facingBet": 0,
   "options": [
    {
     "key": "check",
     "label": "过牌",
     "freqKey": "call",
     "type": "CHECK"
    },
    {
     "key": "raise",
     "label": "下注 9.0 BB",
     "freqKey": "raise",
     "type": "BET"
    }
   ],
   "grid": [
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0.046,
      "raise": 0.954,
      "main": "raise",
      "mix": false,
      "n": 4,
      "cards": [
       "5c4c",
       "5d4d",
       "5h4h",
       "5s4s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.045,
      "raise": 0.955,
      "main": "raise",
      "mix": false,
      "n": 4,
      "cards": [
       "6c5c",
       "6d5d",
       "6h5h",
       "6s5s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.002,
      "raise": 0.998,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "7c6c",
       "7d6d",
       "7h6h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.287,
      "raise": 0.713,
      "main": "raise",
      "mix": true,
      "n": 3,
      "cards": [
       "8c7c",
       "8d7d",
       "8h7h"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 4,
      "cards": [
       "9c8c",
       "9d8d",
       "9h8h",
       "9s8s"
      ]
     },
     {
      "fold": 0,
      "call": 0.135,
      "raise": 0.865,
      "main": "raise",
      "mix": true,
      "n": 6,
      "cards": [
       "9c9d",
       "9c9h",
       "9c9s",
       "9d9h"
      ]
     },
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.808,
      "raise": 0.192,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "TcTd",
       "TcTh",
       "TcTs",
       "TdTh"
      ]
     },
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.847,
      "raise": 0.153,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "JcJd",
       "JcJh",
       "JcJs",
       "JdJh"
      ]
     },
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.759,
      "raise": 0.241,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "QcQd",
       "QcQh",
       "QcQs",
       "QdQh"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 9,
      "cards": [
       "AcQd",
       "AcQh",
       "AcQs",
       "AdQc"
      ]
     }
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 4,
      "cards": [
       "Kc4c",
       "Kd4d",
       "Kh4h",
       "Ks4s"
      ]
     },
     {
      "fold": 0,
      "call": 0.045,
      "raise": 0.955,
      "main": "raise",
      "mix": false,
      "n": 4,
      "cards": [
       "Kc5c",
       "Kd5d",
       "Kh5h",
       "Ks5s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.773,
      "raise": 0.227,
      "main": "call",
      "mix": true,
      "n": 6,
      "cards": [
       "KcKd",
       "KcKh",
       "KcKs",
       "KdKh"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 9,
      "cards": [
       "AcKd",
       "AcKh",
       "AcKs",
       "AdKc"
      ]
     }
    ],
    [
     {
      "fold": 0,
      "call": 0.473,
      "raise": 0.527,
      "main": "raise",
      "mix": true,
      "n": 3,
      "cards": [
       "Ac2c",
       "Ad2d",
       "As2s"
      ]
     },
     {
      "fold": 0,
      "call": 0.001,
      "raise": 0.999,
      "main": "raise",
      "mix": false,
      "n": 2,
      "cards": [
       "Ad3d",
       "As3s"
      ]
     },
     {
      "fold": 0,
      "call": 0.001,
      "raise": 0.999,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Ac4c",
       "Ad4d",
       "As4s"
      ]
     },
     {
      "fold": 0,
      "call": 0.237,
      "raise": 0.763,
      "main": "raise",
      "mix": true,
      "n": 3,
      "cards": [
       "Ac5c",
       "Ad5d",
       "As5s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "AcJc",
       "AdJd",
       "AsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "AcQc",
       "AdQd",
       "AsQs"
      ]
     },
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "AcKc",
       "AdKd",
       "AsKs"
      ]
     },
     {
      "fold": 0,
      "call": 0.001,
      "raise": 0.999,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "AcAd",
       "AcAs",
       "AdAs"
      ]
     }
    ]
   ],
   "hands": {
    "AA": {
     "cards": [
      "Ac",
      "Ad"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0,
       "ev": 10.95
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 1,
       "ev": 14.61
      }
     ],
     "equityVsVillainRange": 0.966
    },
    "AKs": {
     "cards": [
      "Ac",
      "Kc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0,
       "ev": 11.15
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 1,
       "ev": 12.67
      }
     ],
     "equityVsVillainRange": 0.868
    },
    "AKo": {
     "cards": [
      "Ac",
      "Kd"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.0005,
       "ev": 11.31
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.9995,
       "ev": 12.7
      }
     ],
     "equityVsVillainRange": 0.857
    },
    "AQs": {
     "cards": [
      "Ac",
      "Qc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0,
       "ev": 11.25
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 1,
       "ev": 13.23
      }
     ],
     "equityVsVillainRange": 0.862
    },
    "AJs": {
     "cards": [
      "Ac",
      "Jc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.0001,
       "ev": 11.82
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.9999,
       "ev": 13.06
      }
     ],
     "equityVsVillainRange": 0.83
    },
    "ATs": {
     "cards": [
      "Ac",
      "Tc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.0002,
       "ev": 11.34
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.9998,
       "ev": 12.97
      }
     ],
     "equityVsVillainRange": 0.793
    },
    "A5s": {
     "cards": [
      "Ac",
      "5c"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.5745,
       "ev": 11.23
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.4255,
       "ev": 12.91
      }
     ],
     "equityVsVillainRange": 0.783
    },
    "A3s": {
     "cards": [
      "Ad",
      "3d"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0,
       "ev": 11.58
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 1,
       "ev": 13.58
      }
     ],
     "equityVsVillainRange": 0.863
    },
    "KK": {
     "cards": [
      "Kc",
      "Kd"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.8923,
       "ev": 10.4
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.1077,
       "ev": 11.18
      }
     ],
     "equityVsVillainRange": 0.641
    },
    "QQ": {
     "cards": [
      "Qc",
      "Qd"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.757,
       "ev": 10.59
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.243,
       "ev": 11.8
      }
     ],
     "equityVsVillainRange": 0.624
    },
    "JJ": {
     "cards": [
      "Jc",
      "Jd"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.5527,
       "ev": 10.4
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.4473,
       "ev": 11.57
      }
     ],
     "equityVsVillainRange": 0.601
    },
    "TT": {
     "cards": [
      "Tc",
      "Td"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.9856,
       "ev": 11.08
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.0144,
       "ev": 11.89
      }
     ],
     "equityVsVillainRange": 0.547
    },
    "KQs": {
     "cards": [
      "Kc",
      "Qc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.0003,
       "ev": 10.48
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.9997,
       "ev": 11.57
      }
     ],
     "equityVsVillainRange": 0.407
    },
    "QJs": {
     "cards": [
      "Qc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.0002,
       "ev": 10.28
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.9998,
       "ev": 11.59
      }
     ],
     "equityVsVillainRange": 0.294
    },
    "76s": {
     "cards": [
      "7c",
      "6c"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.0111,
       "ev": 11.67
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.9889,
       "ev": 12.25
      }
     ],
     "equityVsVillainRange": 0.522
    },
    "54s": {
     "cards": [
      "5c",
      "4c"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.4757,
       "ev": 11.43
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.5243,
       "ev": 11.94
      }
     ],
     "equityVsVillainRange": 0.401
    }
   },
   "raiseSplit": [
    1
   ],
   "meta": {
    "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
    "iterations": 600000,
    "exploitabilityMbb": 0,
    "stopReason": "iterations",
    "converged": false,
    "durationMs": 1033,
    "rangeNote": "对手 BTN 开池（2.50x）→ 跟 BB 3bet（9.00x） · 范围收窄至全范围 13.0%（GTO 图谱基准 17.3%，其中等效平跟 14.2% · 结构修正 0.75 × 风格 ×1.00） · 实际 230 组合 / 1326 · 本位置对（BTN>BB）中「总是加注」的牌已剔除（KK AKs：对手只 call 未再加注，这些牌不在他范围里） · 混合档（AA QQ AJo JJ A3s：一半跟注一半加注，已按半权重计入）",
    "actions": [
     {
      "type": "CHECK",
      "sizeBB": null,
      "label": "过牌",
      "freq": 0.2422,
      "ev": 10.47
     },
     {
      "type": "BET",
      "sizeBB": 9,
      "label": "下注 9.0 BB",
      "freq": 0.7578,
      "ev": 12.13
     }
    ]
   }
  },
  "p3_flop_oop_964": {
   "id": "p3_flop_oop_964",
   "title": "3bet 底池 · 低牌面先手方（OOP 过牌还是下注）",
   "subtitle": "BB 3bet 后 OOP 先动 · 过牌 / 下注 6.5 BB",
   "note": "低牌面 BB 的 3bet 范围以高张与对子为主，与对手跟 3bet 范围交叠少；这是 cbet 频率最高的典型牌面之一。",
   "board": [
    "9s",
    "6d",
    "4c"
   ],
   "positions": {
    "hero": "BB",
    "villain": "BTN"
   },
   "tableSize": 6,
   "stackBB": 100,
   "actions": [
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "RAISE_TO",
     "amountBB": 2.5
    },
    {
     "street": "PREFLOP",
     "actor": "BB",
     "type": "RAISE_TO",
     "amountBB": 9
    },
    {
     "street": "PREFLOP",
     "actor": "BTN",
     "type": "CALL",
     "amountBB": 6.5
    }
   ],
   "sizes": [
    0.5
   ],
   "pot": 18,
   "facingBet": 0,
   "options": [
    {
     "key": "check",
     "label": "过牌",
     "freqKey": "call",
     "type": "CHECK"
    },
    {
     "key": "raise",
     "label": "下注 9.0 BB",
     "freqKey": "raise",
     "type": "BET"
    }
   ],
   "grid": [
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0.303,
      "raise": 0.697,
      "main": "raise",
      "mix": true,
      "n": 3,
      "cards": [
       "5d4d",
       "5h4h",
       "5s4s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.005,
      "raise": 0.995,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "6c5c",
       "6h5h",
       "6s5s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.005,
      "raise": 0.995,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "7c6c",
       "7h6h",
       "7s6s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.692,
      "raise": 0.308,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "8c7c",
       "8d7d",
       "8h7h",
       "8s7s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "9c8c",
       "9d8d",
       "9h8h"
      ]
     },
     {
      "fold": 0,
      "call": 0.174,
      "raise": 0.826,
      "main": "raise",
      "mix": true,
      "n": 3,
      "cards": [
       "9c9d",
       "9c9h",
       "9d9h"
      ]
     },
     null,
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "TcTd",
       "TcTh",
       "TcTs",
       "TdTh"
      ]
     },
     null,
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "JcJd",
       "JcJh",
       "JcJs",
       "JdJh"
      ]
     },
     null,
     null,
     null
    ],
    [
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.029,
      "raise": 0.971,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "QcQd",
       "QcQh",
       "QcQs",
       "QdQh"
      ]
     },
     null,
     {
      "fold": 0,
      "call": 0.409,
      "raise": 0.591,
      "main": "raise",
      "mix": true,
      "n": 12,
      "cards": [
       "AcQd",
       "AcQh",
       "AcQs",
       "AdQc"
      ]
     }
    ],
    [
     null,
     null,
     {
      "fold": 0,
      "call": 0.01,
      "raise": 0.99,
      "main": "raise",
      "mix": false,
      "n": 3,
      "cards": [
       "Kd4d",
       "Kh4h",
       "Ks4s"
      ]
     },
     {
      "fold": 0,
      "call": 0.002,
      "raise": 0.998,
      "main": "raise",
      "mix": false,
      "n": 4,
      "cards": [
       "Kc5c",
       "Kd5d",
       "Kh5h",
       "Ks5s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0,
      "raise": 1,
      "main": "raise",
      "mix": false,
      "n": 6,
      "cards": [
       "KcKd",
       "KcKh",
       "KcKs",
       "KdKh"
      ]
     },
     {
      "fold": 0,
      "call": 0.31,
      "raise": 0.69,
      "main": "raise",
      "mix": true,
      "n": 12,
      "cards": [
       "AcKd",
       "AcKh",
       "AcKs",
       "AdKc"
      ]
     }
    ],
    [
     {
      "fold": 0,
      "call": 0.426,
      "raise": 0.574,
      "main": "raise",
      "mix": true,
      "n": 4,
      "cards": [
       "Ac2c",
       "Ad2d",
       "Ah2h",
       "As2s"
      ]
     },
     {
      "fold": 0,
      "call": 0.214,
      "raise": 0.786,
      "main": "raise",
      "mix": true,
      "n": 4,
      "cards": [
       "Ac3c",
       "Ad3d",
       "Ah3h",
       "As3s"
      ]
     },
     {
      "fold": 0,
      "call": 0.185,
      "raise": 0.815,
      "main": "raise",
      "mix": true,
      "n": 3,
      "cards": [
       "Ad4d",
       "Ah4h",
       "As4s"
      ]
     },
     {
      "fold": 0,
      "call": 0.426,
      "raise": 0.574,
      "main": "raise",
      "mix": true,
      "n": 4,
      "cards": [
       "Ac5c",
       "Ad5d",
       "Ah5h",
       "As5s"
      ]
     },
     null,
     null,
     null,
     null,
     null,
     {
      "fold": 0,
      "call": 0.571,
      "raise": 0.429,
      "main": "call",
      "mix": true,
      "n": 4,
      "cards": [
       "AcJc",
       "AdJd",
       "AhJh",
       "AsJs"
      ]
     },
     {
      "fold": 0,
      "call": 0.188,
      "raise": 0.812,
      "main": "raise",
      "mix": true,
      "n": 4,
      "cards": [
       "AcQc",
       "AdQd",
       "AhQh",
       "AsQs"
      ]
     },
     {
      "fold": 0,
      "call": 0.241,
      "raise": 0.759,
      "main": "raise",
      "mix": true,
      "n": 4,
      "cards": [
       "AcKc",
       "AdKd",
       "AhKh",
       "AsKs"
      ]
     },
     {
      "fold": 0,
      "call": 0.174,
      "raise": 0.826,
      "main": "raise",
      "mix": true,
      "n": 6,
      "cards": [
       "AcAd",
       "AcAh",
       "AcAs",
       "AdAh"
      ]
     }
    ]
   ],
   "hands": {
    "44": {
     "cards": [
      "4d",
      "4h"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.001,
       "ev": 10.89
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.999,
       "ev": 11.31
      }
     ],
     "equityVsVillainRange": 0.913
    },
    "66": {
     "cards": [
      "6c",
      "6h"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.3621,
       "ev": 10.48
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.6379,
       "ev": 11.32
      }
     ],
     "equityVsVillainRange": 0.933
    },
    "99": {
     "cards": [
      "9c",
      "9d"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.4467,
       "ev": 10.2
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.5533,
       "ev": 11.32
      }
     ],
     "equityVsVillainRange": 0.954
    },
    "AA": {
     "cards": [
      "Ac",
      "Ad"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.1062,
       "ev": 10.11
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.8938,
       "ev": 10.33
      }
     ],
     "equityVsVillainRange": 0.848
    },
    "KK": {
     "cards": [
      "Kc",
      "Kd"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.516,
       "ev": 9.74
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.484,
       "ev": 10.18
      }
     ],
     "equityVsVillainRange": 0.8
    },
    "QQ": {
     "cards": [
      "Qc",
      "Qd"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0,
       "ev": 9.8
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 1,
       "ev": 10.47
      }
     ],
     "equityVsVillainRange": 0.775
    },
    "JJ": {
     "cards": [
      "Jc",
      "Jd"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.0005,
       "ev": 9.87
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.9995,
       "ev": 10.07
      }
     ],
     "equityVsVillainRange": 0.726
    },
    "TT": {
     "cards": [
      "Tc",
      "Td"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.2797,
       "ev": 10.54
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.7203,
       "ev": 10.6
      }
     ],
     "equityVsVillainRange": 0.715
    },
    "AKs": {
     "cards": [
      "Ac",
      "Kc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.3179,
       "ev": 10.41
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.6821,
       "ev": 10.09
      }
     ],
     "equityVsVillainRange": 0.543
    },
    "AKo": {
     "cards": [
      "Ac",
      "Kd"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.9993,
       "ev": 10.27
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.0007,
       "ev": 9.92
      }
     ],
     "equityVsVillainRange": 0.516
    },
    "AQs": {
     "cards": [
      "Ac",
      "Qc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.9999,
       "ev": 10.29
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.0001,
       "ev": 10.19
      }
     ],
     "equityVsVillainRange": 0.523
    },
    "76s": {
     "cards": [
      "7c",
      "6c"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0,
       "ev": 10.06
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 1,
       "ev": 11
      }
     ],
     "equityVsVillainRange": 0.6
    },
    "87s": {
     "cards": [
      "8c",
      "7c"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.4331,
       "ev": 10.16
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.5669,
       "ev": 10.39
      }
     ],
     "equityVsVillainRange": 0.448
    },
    "T8s": {
     "cards": [
      "Tc",
      "8c"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.0363,
       "ev": 10.19
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.9637,
       "ev": 10.5
      }
     ],
     "equityVsVillainRange": 0.359
    },
    "KQs": {
     "cards": [
      "Kc",
      "Qc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.9996,
       "ev": 9.79
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.0004,
       "ev": 9.88
      }
     ],
     "equityVsVillainRange": 0.351
    },
    "QJs": {
     "cards": [
      "Qc",
      "Jc"
     ],
     "strategy": [
      {
       "type": "CHECK",
       "label": "过牌",
       "freq": 0.0007,
       "ev": 10.03
      },
      {
       "type": "BET",
       "label": "下注 9.0 BB",
       "freq": 0.9993,
       "ev": 10.2
      }
     ],
     "equityVsVillainRange": 0.282
    }
   },
   "raiseSplit": [
    1
   ],
   "meta": {
    "source": "本仓库 solveCore 近似均衡求解（V1.41 模型 · 翻前范围图谱驱动 · 逐手牌条件策略）",
    "iterations": 600000,
    "exploitabilityMbb": 0,
    "stopReason": "iterations",
    "converged": false,
    "durationMs": 1034,
    "rangeNote": "对手 BTN 开池（2.50x）→ 跟 BB 3bet（9.00x） · 范围收窄至全范围 13.0%（GTO 图谱基准 17.3%，其中等效平跟 14.2% · 结构修正 0.75 × 风格 ×1.00） · 实际 230 组合 / 1326 · 本位置对（BTN>BB）中「总是加注」的牌已剔除（KK AKs：对手只 call 未再加注，这些牌不在他范围里） · 混合档（AA QQ AJo JJ A3s：一半跟注一半加注，已按半权重计入）",
    "actions": [
     {
      "type": "CHECK",
      "sizeBB": null,
      "label": "过牌",
      "freq": 0.2144,
      "ev": 9.82
     },
     {
      "type": "BET",
      "sizeBB": 9,
      "label": "下注 9.0 BB",
      "freq": 0.7856,
      "ev": 11.06
     }
    ]
   }
  }
 }
};
