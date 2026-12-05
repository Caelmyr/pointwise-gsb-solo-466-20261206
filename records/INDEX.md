# Dye Gate · 两底印交接与接班铺带 · 档案索引

生成时间（场景时钟）：2026-12-05T12:30:00.000Z

## 1. 相别核对（先于交接单，独立档案）
- `discrimination/discrimination-dossier.json` — Marsh/Cinder 各一份未拔针 d=0 原照 + Cinder d=+1 相别斜照与全部格记录。
- 两份 d=0 原照 7×4 RGBA **逐格相同**（见档案 `identityCheck`）；A/B 直路先被共有前针 (2,1)、(4,2) 挡住。
- 相别证据：Cinder d=+1 点原格 **(3,1)**，首挡为**固定中栅中层 @ (2,1)**；Marsh 同格是完整空路。
- 原照 PNG/CSV：`discrimination/marsh-d0.png|csv`、`cinder-d0.png|csv`、`cinder-dplus1-cell-3-1.png|csv`；格记录 `cell-record-cinder-d+1-cell-3-1.json`。

## 2. Marsh 两底印交接单（原装起单独计）
- 主工单：`handover/handover-work-order.json`（ticket HG-MARSH-466-01，含两段真实执行、两份封存证、领班选择）。
- 存盘→打开补第二张的实证：`handover/plan-pin-min/01-after-first-photo-SAVED.json`（仅 P01=A，含进行中的 run）经 `reopenTicket` 回放补 P02=B，完成态见 `02-pin-min-completed-after-reopen.json`。
- 两工况对比矩阵：`handover/plan-comparison.json`（照片数/方向/拔针数/牺牲项/读取格/证号）。
- 方案一 **少碰前针**（领班选定）：2 张原照、0 颗前针；P01 d=+1 在 (2,1) 读 A，P02 d=−1 在 (4,2) 读 B。证：`handover/certificate-pin-min.json`。
- 方案二 **少用原照片**：1 张 d=0 原照 P03 同收 A、B；实际拔过 (2,1)、(4,2) 两颗不同前针并装回（拔针账含 pull/reinstall，触碰不清）。证：`handover/certificate-photo-min.json`。
- 每张原照 PNG/CSV：`handover/photos/`。领班决定：`handover/foreman-decision.json`。
- 每条证保留：所用原照冻结快照、每张方向与曝光时在位针、A/B 原坐标与读取格/路径、合规校验、实际拔针账。

## 3. 接班台独立记录
- `shift/shift-record.json` — 三份来卡的 7×4 全格状态、铺带校验、结论与上游引用。
- 实卡一可铺成的实际来路：**A(2,1) → (2,2) → (3,2) → (3,1) → (4,1) → B(4,2)**（六槽各一次，全相邻）。图：`shift/shift-band-card-east.svg`，文本：`shift/shift-band-route.txt`。
- 实卡二（(4,1) 换成 (1,1)）**不能铺成**：(1,1) 是仅邻 A 的死端实槽，度数 1 只能当端点，而端点固定 A、B。
- 缺读卡：**待读 (1,1)、(4,1) 两格**（已知恰一开）；(4,1) 开则复现实卡一路径，(1,1) 开则不可铺；未读格一律保持 pending。

## 4. 完整性
- `INDEX.json` 列出每个文件字节数与 sha256。
- 复算：`node scripts/build_records.mjs`；测试：`node --test`。