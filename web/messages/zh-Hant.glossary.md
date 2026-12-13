# Traditional Chinese glossary (zh-Hant, as written in Taiwan)

The words padbench's Traditional Chinese uses for controllers and what it measures, each with where
it comes from (docs/plan.md, Translations from day one). It is written as Taiwan writes it, its
words and not only its characters: 控制器 rather than 手柄, 預設 rather than 默認, 檔案 rather
than 文件. A translation of a message reads the English and the Simplified Chinese
(`zh-Hans.glossary.md`) beside each other and uses these words; a change to one changes every
message that uses it. Each message says what the Simplified Chinese says, in the same way, but for
these terms and Taiwan's words, so a change to a message's wording in one is made in the other
too. Help's articles are not translated yet, and show in Simplified Chinese.

## How the sources were read

- **F (fetched):** the source file itself, read at a pinned commit:
  - **ST-DS4, ST-XB, ST-NS:** Valve's Traditional Chinese strings for Steam's controller settings,
    at [SteamDatabase/SteamTracking@27d30dd](https://github.com/SteamDatabase/SteamTracking/tree/27d30dd4ada79f949c7041334d629ab06483d799/ClientExtracted/controller_base/localization):
    `dualshock_4_tchinese.txt`, `xbox_one_tchinese.txt` and `switch_controller_tchinese.txt`.
  - **ST-SC:** the same commit's strings for Steam's own controllers, the Steam Deck's among them,
    `steam_controller_tchinese.txt`.
  - **ST-UI:** the same commit's Steam client strings, `steamui/localization/steamui_tchinese.json`.
- **U (unconfirmed):** the word as Taiwan's makers' sites and players write it, not fetched from
  this machine, so it wants a look; the reason for the choice is given where it is not plain.

## Style

- **Formal written Chinese (書面語),** with no internet slang. The reader is addressed as 你.
- **Taiwan's words,** not the Simplified text's converted character by character: 設定, 預設,
  檔案, 軟體, 裝置, 資料, 支援, 載入, 連結, 選單, 視窗, 分頁 (a browser's tab), 螢幕, 滑鼠,
  影片, 網路, 程式, 介面, 品質, 硬體, 使用者, 偵測, 辨識, 紀錄.
- **Controller labels stay as printed:** ✕ ○ □ △, A B X Y, LB/RB, L1/R1, L2/R2, ZL/ZR, L3/R3,
  Select, Start. So do names: PadBench, DualSense, Xbox, PlayStation, Gamepad API, WebHID, WebUSB.
- **Full-width punctuation** (，。：；（）), with 「」 for quotation, and 『』 inside it; a space
  between Chinese and a Latin word or a number, as 透過 WebHID 讀取 and 1,000 Hz, but none before
  or after full-width punctuation.
- **Units** as symbols beside a figure (Hz, ms, °/s, g, km/h), but seconds as 秒. Numbers come
  through `Intl`.
- **A label a message names** is quoted as the screen shows it (「原始資料」分頁).
- **A variable that holds a Chinese word** takes no space around it (按住{first}); one that holds
  a label, a number or a name does ({count} 個).

## Terms

| English                                             | 繁體中文                             | Source                   | Note                                                                                                                                                 |
| --------------------------------------------------- | ------------------------------------ | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| controller, gamepad, pad                            | 控制器                               | U                        | Sony's and Microsoft's Taiwan sites name their products 無線控制器; players say 手把, which the landing's call to connect uses                       |
| gamepad tester                                      | 控制器測試                           | U                        |                                                                                                                                                      |
| stick, thumbstick                                   | 搖桿 (左搖桿, 右搖桿)                | F ST-XB「左搖桿移動」    | Sony says 操作桿                                                                                                                                     |
| stick click                                         | 搖桿下壓 / 按下左搖桿                | F ST-XB「左搖桿下壓」    |                                                                                                                                                      |
| button                                              | 按鈕                                 | F ST-DS4「X 按鈕」       | Xbox's say 鍵, as LT 鍵                                                                                                                              |
| face buttons                                        | 正面按鈕                             | U                        |                                                                                                                                                      |
| d-pad                                               | 方向按鈕                             | F ST-DS4「方向按鈕上」   |                                                                                                                                                      |
| trigger                                             | 扳機                                 | U                        | Players also write 板機; 扳機 is the word's own character                                                                                            |
| shoulder button, bumper                             | 肩部按鈕                             | U                        |                                                                                                                                                      |
| touchpad                                            | 觸控板                               | F ST-DS4「左觸控板輕觸」 |                                                                                                                                                      |
| light bar                                           | 燈條                                 | U                        | Sony Taiwan's word                                                                                                                                   |
| player lights                                       | 玩家指示燈                           | U                        |                                                                                                                                                      |
| Home ring (Switch Pro)                              | HOME 按鈕指示燈環                    | U                        | Nintendo Taiwan writes HOME 按鈕                                                                                                                     |
| Create, Options, Mute                               | 建立, 選項, 靜音                     | F ST-DS4「靜音按鈕」     | Steam says 創建; Sony Taiwan says 建立                                                                                                               |
| View, Menu, Share (Xbox)                            | 檢視, 功能表, 分享                   | F ST-XB「分享按鈕」      | Microsoft Taiwan's words                                                                                                                             |
| Home, Capture (Nintendo)                            | HOME, 擷取                           | U                        | Nintendo Taiwan's words                                                                                                                              |
| Steam, Quick Access, trackpads (Steam)              | Steam, 快捷選單, 左觸控板, 右觸控板  | F ST-SC, ST-UI           | ST-SC「左觸控板點擊」, ST-UI「這是快捷選單鍵」; the back buttons stay L4, L5, R4 and R5                                                              |
| vibration, rumble                                   | 震動                                 | U                        | Taiwan writes 震動 where the Simplified text writes 振动                                                                                             |
| motor                                               | 馬達                                 | U                        |                                                                                                                                                      |
| linear actuator                                     | 線性馬達                             | U                        |                                                                                                                                                      |
| voice coil                                          | 音圈馬達                             | U                        |                                                                                                                                                      |
| haptic feedback                                     | 觸覺回饋                             | U                        | Sony Taiwan's word                                                                                                                                   |
| adaptive triggers                                   | 自適應扳機                           | U                        | Sony Taiwan's word                                                                                                                                   |
| trigger effect                                      | 扳機效果                             | U                        |                                                                                                                                                      |
| motion, motion sensors                              | 體感, 動態感應器                     | U                        | Sony Taiwan says 動態感應器                                                                                                                          |
| gyroscope                                           | 陀螺儀                               | F ST-DS4「陀螺儀移動」   |                                                                                                                                                      |
| accelerometer                                       | 加速度計                             | U                        |                                                                                                                                                      |
| battery, charging                                   | 電池, 充電中                         | U                        |                                                                                                                                                      |
| Bluetooth, USB, wired, wireless dongle              | 藍牙, USB, 有線, 無線接收器          | U                        |                                                                                                                                                      |
| pairing                                             | 配對                                 | U                        |                                                                                                                                                      |
| firmware                                            | 韌體                                 | U                        |                                                                                                                                                      |
| calibration                                         | 校正                                 | U                        |                                                                                                                                                      |
| stick drift                                         | 搖桿飄移, 飄移                       | U                        | The word Taiwan's players search with                                                                                                                |
| dead zone                                           | 死區                                 | U                        |                                                                                                                                                      |
| polling rate                                        | 回報率                               | U                        |                                                                                                                                                      |
| report rate                                         | 報告頻率                             | U                        |                                                                                                                                                      |
| chatter, bounce                                     | 連擊, 按鍵連擊                       | U                        | As in Simplified: 按鍵 before it reads as the fault, not a combo. The Buttons tile says 雙擊問題, as Taiwan names a mouse's switch that clicks twice |
| latency, delay                                      | 延遲                                 | U                        |                                                                                                                                                      |
| jitter                                              | 抖動                                 | U                        |                                                                                                                                                      |
| report (HID)                                        | 報告                                 | U                        |                                                                                                                                                      |
| source (where input is read)                        | 讀取方式                             | U                        |                                                                                                                                                      |
| full report, reduced mode                           | 完整報告, 精簡模式                   | U                        |                                                                                                                                                      |
| layout, labels                                      | 配置, 按鈕標示                       | U                        |                                                                                                                                                      |
| arcade stick                                        | 格鬥搖桿                             | U                        | Taiwan's word for the boxed stick                                                                                                                    |
| leverless                                           | 全按鍵 (全按鍵控制器)                | U                        |                                                                                                                                                      |
| fight pad                                           | 格鬥控制器                           | U                        |                                                                                                                                                      |
| SOCD                                                | SOCD, 相反方向                       | U                        |                                                                                                                                                      |
| last input wins, first input wins, up wins, neutral | 後輸入優先, 先輸入優先, 上優先, 中立 | U                        |                                                                                                                                                      |
| commands (fighting game)                            | 指令                                 | U                        |                                                                                                                                                      |
| quarter-circle forward / back                       | 波動 / 反波動 (236 / 214)            | U                        |                                                                                                                                                      |
| dragon punch / reverse                              | 昇龍 / 反昇龍 (623 / 421)            | U                        | Capcom's Taiwan releases write 昇龍拳                                                                                                                |
| half-circle, full circle                            | 前半圈 / 後半圈, 轉一圈              | U                        |                                                                                                                                                      |
| charge                                              | 集氣                                 | U                        | Taiwan's players' word                                                                                                                               |
| dash, back-dash                                     | 前衝, 後衝                           | U                        |                                                                                                                                                      |
| input history                                       | 輸入紀錄                             | U                        |                                                                                                                                                      |
| training dummy                                      | 訓練假人                             | U                        |                                                                                                                                                      |
| punch, kick, throw                                  | 拳, 腳, 投技                         | U                        |                                                                                                                                                      |
| shoot 'em up                                        | 彈幕射擊                             | U                        |                                                                                                                                                      |
| first-person shooter                                | 第一人稱射擊                         | U                        |                                                                                                                                                      |
| racing                                              | 競速                                 | U                        |                                                                                                                                                      |
| steering                                            | 轉向                                 | U                        |                                                                                                                                                      |
| aim down sights                                     | 開鏡瞄準                             | U                        |                                                                                                                                                      |
| press point, release point                          | 按下判定點, 放開判定點               | U                        |                                                                                                                                                      |
| keyboard mapping                                    | 按鍵對應                             | U                        |                                                                                                                                                      |
| light, dark, auto                                   | 淺色, 深色, 自動                     | U                        |                                                                                                                                                      |
| high contrast                                       | 高對比                               | U                        | Windows Taiwan's word                                                                                                                                |
| the stage (where the pad is drawn)                  | 主區域                               | U                        |                                                                                                                                                      |
| presents as (a pad, to a computer)                  | 標示為                               | U                        |                                                                                                                                                      |
| board (in an arcade stick)                          | 主機板                               | U                        |                                                                                                                                                      |
| recognised (a pad PadBench decodes)                 | 能辨識的控制器                       | U                        |                                                                                                                                                      |
| descriptor (HID)                                    | 描述元                               | U                        | Microsoft Taiwan's word                                                                                                                              |
| HID, Human Interface Device                         | HID, 人性化介面裝置                  | U                        | The name Windows' Device Manager gives the class in Taiwan                                                                                           |
| frame                                               | 幀                                   | U                        |                                                                                                                                                      |
| tab (a browser's)                                   | 分頁                                 | U                        |                                                                                                                                                      |
| tab (in a panel)                                    | 分頁                                 | U                        |                                                                                                                                                      |
| privacy                                             | 隱私權                               | U                        |                                                                                                                                                      |
| feedback                                            | 意見回饋                             | U                        |                                                                                                                                                      |
| help                                                | 說明                                 | U                        |                                                                                                                                                      |
