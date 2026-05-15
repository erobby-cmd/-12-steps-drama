# אנליזה תאורטית - סימולטור Day Trading על Pump.fun

> מסמך תאורטי המהווה בסיס לבניית סימולטור מסחר יומי על בסיס סטטיסטיקות
> של continuation probability במטבעות Pump.fun ברשת Solana.

---

## תוכן עניינים

1. [מטרת המסמך](#1-מטרת-המסמך)
2. [מודל Pump.fun המתמטי](#2-מודל-pumpfun-המתמטי)
3. [ניסוח הבעיה הסטטיסטית](#3-ניסוח-הבעיה-הסטטיסטית)
4. [הגדרות חיוניות](#4-הגדרות-חיוניות)
5. [Features לאיסוף](#5-features-לאיסוף)
6. [ספים (Thresholds) לבחינה](#6-ספים-thresholds-לבחינה)
7. [בעיות מתודולוגיות](#7-בעיות-מתודולוגיות)
8. [ארכיטקטורת הסימולטור](#8-ארכיטקטורת-הסימולטור)
9. [מדדי הצלחה](#9-מדדי-הצלחה)
10. [אסטרטגיות בסיס לבחינה](#10-אסטרטגיות-בסיס-לבחינה)
11. [סיכונים ומגבלות](#11-סיכונים-ומגבלות)

---

## 1. מטרת המסמך

לבנות בסיס תאורטי לסימולטור שמבצע backtesting של אסטרטגיית
"קנייה בסף + מכירה ב-30% עלייה" על מטבעות Pump.fun. המסמך
מגדיר את המודל המתמטי, ה-features, המתודולוגיה הסטטיסטית, וההנחות
המוקדמות שעל בסיסן תיבנה התשתית.

**שאלת המחקר המרכזית**:

> בהינתן שמטבע X הגיע ל-market cap של MC₀ בזמן t₀,
> מהי ההסתברות שהוא יגיע ל-MC₀ × 1.30 בזמן t₀ + Δt,
> מבלי לרדת מתחת ל-MC₀ × (1 - StopLoss) קודם?

---

## 2. מודל Pump.fun המתמטי

### 2.1 שלב Bonding Curve (לפני Graduation)

Pump.fun משתמש ב-**constant product AMM** עם virtual reserves:

```
x × y = k

x = SOL virtual reserves   (התחלתי: 30 SOL)
y = Token virtual reserves (התחלתי: 1,073,000,000 tokens)
k = constant              (≈ 32,190,000,000)
```

**Supply תמיד**: 1,000,000,000 tokens (כל המטבעות)

**Real reserves** מתחילים ב-0 SOL ו-793M tokens (השאר במזומן עוקפים).

### 2.2 חישוב Market Cap בזמן t

```
SOL_in_pool = real SOL accumulated since launch
tokens_sold = 793M - real_tokens_remaining
price_per_token_in_SOL = (30 + SOL_in_pool) / (1,073M - tokens_sold)
market_cap_SOL = price_per_token × 1B
market_cap_USD = market_cap_SOL × SOL_price_USD
```

### 2.3 נקודת Graduation

המטבע "מסיים את ה-bonding curve" כאשר נאספים **85 SOL** מ-buyers.
ב-SOL price של 150$ זה ≈ 12,750$ נזילות אמיתית, אבל
ה-market cap הנומינלי בנקודה זו ≈ **69,000$**.

בעת graduation:
- 85 SOL + 200M tokens נשרפים ל-LP על Raydium
- LP tokens נשרפים (rugpull-proof)
- מ-Pump.fun נגבית עמלה של 6 SOL

### 2.4 שלב Post-Graduation

מ-69K$ ומעלה ה-market cap נקבע ע"י Raydium AMM
(constant product עם נזילות אמיתית). הדינמיקה כאן שונה:

- אין יותר curve מובנית - שוק חופשי
- Slippage גדל משמעותית בעסקאות גדולות
- אפשר לקנות/למכור בלי לעבור curve
- MEV bots פעילים יותר

---

## 3. ניסוח הבעיה הסטטיסטית

### 3.1 הגדרה פורמלית

יהי **T** סט הטוקנים שנוצרו ב-Pump.fun בחלון זמן הניתוח.
לכל טוקן τ ∈ T נסמן:

- `MC_τ(t)` = market cap של τ בזמן t
- `τ_birth` = זמן יצירת הטוקן
- `τ_death` = הזמן האחרון בו היה volume > 0 (או הזמן הנוכחי)

לכל סף `θ` (למשל 100,000$) ולכל טוקן τ נגדיר:

```
first_touch(τ, θ) = min { t ≥ τ_birth : MC_τ(t) ≥ θ }
```

(אם לא נגע אף פעם - אירוע ריק)

### 3.2 ההסתברות שאנו מודדים

```
P_continuation(θ, r, Δt, SL) =

  | { τ ∈ T : reached_target(τ, θ, r, Δt, SL) } |
  ──────────────────────────────────────────────────
  | { τ ∈ T : touched_threshold(τ, θ) } |
```

כאשר:
- **`touched_threshold(τ, θ)`** = ∃ t : MC_τ(t) ≥ θ
- **`reached_target(τ, θ, r, Δt, SL)`** = ∃ t' ∈ [t, t+Δt]:
  - MC_τ(t') ≥ θ × (1 + r)
  - ולא היה t'' ∈ [t, t'] עם MC_τ(t'') < θ × (1 - SL)

### 3.3 פרמטרים שצריך לבחור (Hyperparameters)

| פרמטר | תיאור | טווח לבחינה |
|-------|---------|--------------|
| `θ` | סף market cap | 30K, 50K, 70K, 100K, 150K, 250K, 500K, 1M, 2M, 5M |
| `r` | יעד עלייה | 30% (העיקרי), נבחן גם 15%, 50%, 100% |
| `Δt` | חלון זמן | 1 min, 5 min, 15 min, 1 hour, 4 hours, 24 hours |
| `SL` | Stop Loss | 10%, 15%, 20%, 30% |

### 3.4 הרחבה: Joint Probability

חשוב יותר מההסתברות הבודדת היא ההסתברות **המותנית בתכונות**:

```
P(target | threshold, features) =

       P(target ∧ threshold ∧ features)
       ─────────────────────────────────
              P(threshold ∧ features)
```

זה מה שיהפוך את הסימולטור לרווחי - לא לקנות **כל** מטבע שמגיע
ל-100K, אלא רק את אלה עם features נכונים.

---

## 4. הגדרות חיוניות

### 4.1 "אירוע מסחר" - Trading Event

מטבע יכול לגעת בסף, לרדת, ולחזור. צריך החלטה:

**אופציה A - First Touch Only (מומלצת לבסיס)**:
כל מטבע תורם אירוע אחד לכל סף - הפעם הראשונה שנגע בו.

**אופציה B - All Touches with Cooldown**:
ניתן לספור מספר אירועים עם cooldown של X דקות, אבל זה מורכב יותר
ועלול ליצור correlation בין דגימות.

**החלטה לסימולטור הראשוני**: אופציה A.

### 4.2 "מטבע מת" - Dead Token

מטבע נחשב מת אם לא היה volume > $100 ב-10 דקות רצופות.
חשוב להחריג מטבעות מתים מהמדגם אחרי שהם מתים, אבל **לכלול**
את הירידה שלהם לאפס (זה חלק מהדאטה).

### 4.3 "Look-Ahead Bias" - הימנעות

הסימולטור **חייב** להחליט אם לקנות רק על סמך מידע שהיה זמין ב-t₀.
זה אומר:

- **Features שמותר להשתמש בהן**: holders count עד t₀, dev holdings עד t₀,
  volume ב-window שלפני t₀.
- **Features אסורות**: ATH של הטוקן (לא ידוע ב-t₀), final outcome.

### 4.4 Train/Test Split

חובה **chronological split** - לא random:

```
Train:    תחילת תקופה  עד  -20 ימים
Validate: -20 ימים     עד  -10 ימים
Test:     -10 ימים     עד  היום
```

אחרת overfitting מובטח.

---

## 5. Features לאיסוף

### 5.1 Token-Level Features (סטטיים)

| Feature | סוג | חשיבות צפויה |
|---------|------|--------------|
| `creator_address` | string | גבוהה - לזהות "good devs" vs scammers |
| `creator_token_count` | int | בינונית - serial creators |
| `creator_success_rate` | float | גבוהה אם > 0 |
| `token_name_length` | int | נמוכה |
| `has_image` | bool | נמוכה |
| `has_social_links` | bool | בינונית |
| `launch_hour_utc` | int (0-23) | בינונית - אסיה/אמריקה |

### 5.2 Pre-Threshold Features (דינמיים, עד נקודת הסף)

| Feature | תיאור | חשיבות צפויה |
|---------|---------|--------------|
| `time_to_threshold_seconds` | כמה זמן לקח להגיע מ-launch לסף | **גבוהה מאוד** |
| `holders_count_at_threshold` | מספר holders ייחודיים | **גבוהה מאוד** |
| `dev_holdings_pct` | % שהדב מחזיק | **גבוהה** |
| `top_10_holders_pct` | concentration ב-10 הגדולים | **גבוהה** |
| `volume_last_1min_usd` | volume בדקה האחרונה | **גבוהה** |
| `volume_last_5min_usd` | volume ב-5 דקות אחרונות | גבוהה |
| `tx_count_last_5min` | מספר טרנזקציות | בינונית |
| `unique_buyers_last_5min` | קונים ייחודיים | גבוהה |
| `buy_sell_ratio_last_5min` | יחס קונים/מוכרים | גבוהה |
| `avg_buy_size_usd` | גודל קנייה ממוצע | בינונית |
| `largest_buy_last_5min_usd` | "ווייל" detect | גבוהה |

### 5.3 Wallet Quality Features

| Feature | תיאור |
|---------|---------|
| `pct_buys_from_sniper_wallets` | % מהקניות מארנקי snipers ידועים |
| `pct_buys_from_smart_money` | % מארנקים שיצרו רווח >X בעבר |
| `pct_buys_from_fresh_wallets` | % מארנקים בני <24h |

### 5.4 Market Context Features

| Feature | תיאור |
|---------|---------|
| `sol_price_usd` | מחיר SOL בזמן הסף |
| `sol_price_change_1h_pct` | מומנטום SOL |
| `total_pumpfun_volume_1h` | volume גלובלי על Pump.fun |
| `new_tokens_last_1h` | קצב יצירת טוקנים |
| `graduations_last_1h` | קצב graduations |
| `is_weekend` | bool |
| `hour_of_day_utc` | int |

---

## 6. ספים (Thresholds) לבחינה

### 6.1 ספי MC היסטוריים-פסיכולוגיים

ה"ספים העגולים" שהקהילה מכבדת:

```
$10K, $20K, $30K, $50K
$69K  ← נקודת graduation (קריטי - שינוי משטר)
$100K, $150K, $200K, $250K
$500K, $750K
$1M, $2M, $3M, $5M
$10M+
```

### 6.2 ספי MC יחסיים

לעיתים מועיל יותר לבחון יחס למחיר ATH או ל-graduation:

```
0.5x graduation MC  = ~$35K
1.0x graduation MC  = ~$69K
1.5x graduation MC  = ~$103K
2.0x                = ~$138K
5.0x                = ~$345K
10.0x               = ~$690K
```

### 6.3 הצעת ספים לבחינה ראשונית

לשלב הראשון נמליץ לבחון 6 ספים בלבד (לחיסכון בזמן חישוב):

```
30K, 70K, 100K, 250K, 500K, 1M
```

ולכל אחד 4 צירופי (Δt, SL):

```
(5min, 15%), (15min, 15%), (1h, 20%), (4h, 25%)
```

= **24 cells סטטיסטיים** לכל פילוח feature.

---

## 7. בעיות מתודולוגיות

### 7.1 Survivorship Bias

**הבעיה**: אם נסתכל רק על מטבעות שהגיעו ל-100K, נראה ש-X% מהם
הגיעו גם ל-130K. אבל הסט הזה כבר מוטה כלפי "מומנטום".

**הפתרון**: חישוב P_continuation תמיד יעשה על **כל** הטוקנים
שנגעו בסף, כולל אלה שמיד אחר כך מתו. זה התשובה האמיתית לשאלה
"אם קניתי ב-100K, מה הסיכוי שאמכור ב-130K".

### 7.2 Look-Ahead Bias

**הבעיה**: features שמשתמשות במידע מהעתיד מבחינת t₀ יוצרות
מודל בלתי-שמיש בפועל.

**הפתרון**: עבור כל feature, יש לוודא שניתנת לחישוב **לפני**
או **בדיוק בזמן** הגיעה לסף, לא אחרי.

### 7.3 Slippage Modeling

**הבעיה**: בנתונים היסטוריים, "המטבע נגע ב-100K" אבל אם **אתה**
היית קונה את הקנייה הזו, היית דוחף אותו ל-102K.

**הפתרון**: מודל slippage לכל position size:

```
slippage_pct = position_size_usd / liquidity_usd × C

C = constant מקדם, ~0.5 ל-bonding curve, ~0.3 ל-Raydium
```

לפוזיציה של 1000$ במטבע עם 50K נזילות → slippage ~1%.

### 7.4 MEV / Front-Running

**הבעיה**: בעולם האמיתי, הבוטים רואים את ה-tx שלך ב-mempool
וקונים לפניך, מעלים את המחיר, ואז מוכרים לך ביוקר (sandwich attack).

**הפתרון**: בסימולטור הראשוני - להוסיף "MEV tax" של 0.5-2%
לכל entry. בשלב מאוחר יותר - להשתמש ב-Jito bundles model.

### 7.5 Priority Fees

**הבעיה**: בזמני עומס, transaction של $0.0001 fee תיתקע
דקות, וה-fill price יהיה שונה משמעותית.

**הפתרון**: לדגום `priority_fee_required` היסטורי לכל זמן,
ולהוסיף אותו כעלות. בערך 0.001-0.01 SOL לכל tx.

### 7.6 Regime Changes

**הבעיה**: התנהגות השוק ב-Q1 2024 הייתה שונה מ-Q4 2025. מודל
שאומן על דאטה ישן ייכשל על דאטה חדש.

**הפתרון**:
- Train/test chronological split (כבר הוזכר)
- בחינה של **decay** של ההסתברויות - האם הן יציבות לאורך זמן?
- שימוש ב-rolling window (למשל אימון על 60 ימים אחרונים בלבד)

### 7.7 Selection Bias של ספים עגולים

**הבעיה**: המספרים $100K, $1M הם **לא** סתם רמות -
הם נקודות שבהן הרבה sellers מציבים limit orders. אז ההתנהגות
מסביבם **שונה** מאשר סביב $123K או $987K.

**הפתרון**: לבחון גם ספים "אקראיים" כ-control group.

---

## 8. ארכיטקטורת הסימולטור

### 8.1 שכבות

```
┌────────────────────────────────────────────────────────┐
│ Layer 5: Strategy Layer                                │
│ - Entry rules (P_threshold), exit rules, sizing        │
│ - Risk management (max concurrent positions, etc.)     │
└────────────────────────────────────────────────────────┘
                          ↑
┌────────────────────────────────────────────────────────┐
│ Layer 4: Backtesting Engine                            │
│ - Event-driven simulation                              │
│ - Slippage + MEV + fees model                         │
│ - P&L tracking, drawdown calc                          │
└────────────────────────────────────────────────────────┘
                          ↑
┌────────────────────────────────────────────────────────┐
│ Layer 3: Statistical Models                            │
│ - P_continuation(θ, r, Δt, SL | features) tables       │
│ - Optional: ML model (XGBoost/RF) for probability      │
└────────────────────────────────────────────────────────┘
                          ↑
┌────────────────────────────────────────────────────────┐
│ Layer 2: Feature Engineering                           │
│ - Token timeline → events                              │
│ - Events × features → labeled dataset                  │
└────────────────────────────────────────────────────────┘
                          ↑
┌────────────────────────────────────────────────────────┐
│ Layer 1: Data Ingestion                                │
│ - Bitquery / Helius / Shyft → parquet                  │
│ - Per-token: trades, prices (1-min OHLCV)              │
└────────────────────────────────────────────────────────┘
```

### 8.2 Data Schema

#### `tokens` table

```sql
token_address     TEXT PRIMARY KEY
created_at        TIMESTAMP
creator           TEXT
name              TEXT
symbol            TEXT
graduated_at      TIMESTAMP NULL
death_at          TIMESTAMP NULL
ath_market_cap    NUMERIC
```

#### `candles_1m` table (גדול - פרטיציות לפי יום)

```sql
token_address     TEXT
timestamp         TIMESTAMP
open_mc_usd       NUMERIC
high_mc_usd       NUMERIC
low_mc_usd        NUMERIC
close_mc_usd      NUMERIC
volume_usd        NUMERIC
buy_count         INTEGER
sell_count        INTEGER
unique_buyers     INTEGER
unique_sellers    INTEGER

PRIMARY KEY (token_address, timestamp)
```

#### `threshold_events` table (הטבלה החשובה)

```sql
token_address     TEXT
threshold_usd     NUMERIC
first_touch_ts    TIMESTAMP
mc_at_touch       NUMERIC
-- features in 5min before
holders_count     INTEGER
dev_pct           NUMERIC
top10_pct         NUMERIC
volume_5m_usd     NUMERIC
unique_buyers_5m  INTEGER
-- outcomes (labels)
reached_plus15_5m  BOOLEAN
reached_plus30_5m  BOOLEAN
reached_plus15_1h  BOOLEAN
reached_plus30_1h  BOOLEAN
hit_stop_5m        BOOLEAN
hit_stop_1h        BOOLEAN
max_mc_next_1h     NUMERIC
min_mc_next_1h     NUMERIC
```

### 8.3 Event-Driven Simulator Pseudocode

```python
class Simulator:
    def __init__(self, strategy, capital, fees, slippage):
        self.strategy = strategy
        self.cash = capital
        self.positions = {}
        self.history = []

    def step(self, candle):
        # Update positions
        for pos in list(self.positions.values()):
            if self.strategy.should_exit(pos, candle):
                self.close_position(pos, candle)

        # Check for entries
        if self.strategy.should_enter(candle, self.positions):
            self.open_position(candle)

    def open_position(self, candle):
        size = self.strategy.position_size(self.cash)
        slip = self.slippage_model(size, candle.liquidity)
        fill_price = candle.close * (1 + slip)
        # ...

    def close_position(self, pos, candle):
        slip = self.slippage_model(pos.size, candle.liquidity)
        fill_price = candle.close * (1 - slip)
        pnl = (fill_price - pos.entry) * pos.size - fees
        self.cash += pos.size * fill_price - fees
        self.history.append({...})
```

---

## 9. מדדי הצלחה

### 9.1 מדדים בסיסיים

| מדד | נוסחה | מטרה |
|-----|---------|---------|
| **Total Return** | (final - initial) / initial | > 0 |
| **Win Rate** | wins / total_trades | > 35-40% (תלוי R:R) |
| **Avg Win / Avg Loss** | mean(wins) / abs(mean(losses)) | > 1.5 |
| **Expectancy** | win_rate × avg_win - lose_rate × avg_loss | > 0 |
| **Profit Factor** | total_wins_$ / total_losses_$ | > 1.5 |

### 9.2 מדדי סיכון

| מדד | נוסחה | מטרה |
|-----|---------|---------|
| **Max Drawdown** | max((peak - trough) / peak) | < 30% |
| **Sharpe Ratio** | mean_return / std_return | > 1.5 |
| **Sortino Ratio** | mean_return / downside_std | > 2.0 |
| **Calmar Ratio** | annual_return / max_drawdown | > 1.0 |

### 9.3 מדדי operational

| מדד | למה זה חשוב |
|-----|--------------|
| **Avg holding time** | האם הסטרטגיה day trading באמת? |
| **Trades per day** | כמה ביצועים נדרשים? |
| **Capital utilization** | כמה % מהזמן הכסף "עובד"? |
| **Slippage cost / Gross PnL** | האם slippage שורף את הרווח? |

---

## 10. אסטרטגיות בסיס לבחינה

### 10.1 Strategy A: "Naive Threshold Buy"

```
ENTRY:  כל מטבע שנגע ב-100K לראשונה
EXIT:   +30% (TP) או -15% (SL) או 1h timeout
SIZE:   $100 לכל position, max 5 בו-זמנית
```

הבייסליין. נצפה שזה יהיה הפסדי.

### 10.2 Strategy B: "Filtered Threshold Buy"

```
ENTRY:  מטבע שנגע ב-100K לראשונה, AND:
        - dev_pct < 5%
        - holders > 200
        - volume_5m_usd > $20K
        - top10_pct < 30%
EXIT:   +30% (TP) או -15% (SL) או 1h timeout
SIZE:   $100, max 5
```

### 10.3 Strategy C: "Probability-Weighted"

```
ENTRY:  כל מטבע שנגע בסף עם P_continuation > 50%
        (מחושב מהטבלה הסטטיסטית בזמן ריצה)
EXIT:   +30% (TP) או -15% (SL) או 1h timeout
SIZE:   proportional ל-(P - 0.5)
```

### 10.4 Strategy D: "Trailing Stop"

```
ENTRY:  כמו B
EXIT:   +15% מעל ה-ATH של הפוזיציה, או +50% (TP), או 1h timeout
SIZE:   $100, max 5
```

ניסיון לתפוס "runners" - מטבעות שעולים הרבה.

### 10.5 Strategy E: "Multi-Threshold Pyramiding"

```
ENTRY 1: ב-100K, $100
ENTRY 2: ב-150K (אם עוד מחזיק), $50 נוסף
ENTRY 3: ב-225K, $25 נוסף
EXIT:    Trailing stop -20% מ-ATH
```

---

## 11. סיכונים ומגבלות

### 11.1 סיכונים סטטיסטיים

1. **Overfitting**: גם עם chronological split, יש סיכון שהמודל
   ילמד על noise. הפתרון: simplicity + cross-validation.

2. **Regime change**: השוק יכול להשתנות מחר. כל מודל מבוסס-עבר
   הוא בסכנה. הפתרון: monitoring + retraining.

3. **Tail risk**: ההתפלגות של תשואות memecoins היא **fat-tailed**.
   מטבע אחד יכול לעלות 1000x ולכסות על 100 מטבעות שהפסידו 100%.
   מדדים כמו Sharpe הם פחות מדויקים.

### 11.2 סיכונים מעשיים

1. **Latency**: אם הסימולטור מניח fill תוך 1 שנייה אבל בפועל
   זה 5 שניות - הביצועים בפועל יהיו גרועים בהרבה.

2. **MEV/Front-running**: סוחרים אוטומטיים מאוד מתקדמים פעילים
   על Pump.fun. בלי Jito bundles + RPC ייעודי, המודל לא ישרוד.

3. **Liquidity constraints**: $1000 position במטבע של 30K MC
   זה 3% מה-MC. השוק יזיז משמעותית.

4. **Smart contract risk**: bugs ב-Pump.fun או ב-Raydium יכולים
   לאפס פוזיציות (קרה כבר במספר אירועים).

### 11.3 סיכונים רגולטוריים

1. **AML/KYC**: רוב הברוקרים דורשים KYC. שימוש לא-KYC עלול
   להוביל להקפאת נכסים.

2. **Tax**: כל טרייד הוא אירוע מס. סוחר יומי יכול ליצור אלפי
   אירועי מס בחודש.

3. **Securities classification**: יש סיכון שמטבעות מסוימים יוגדרו
   ככ-securities רטרואקטיבית.

### 11.4 מגבלות שצריך להזכיר שוב

⚠️ **כל הסטטיסטיקות הן רטרוספקטיביות**. אין שום ערובה שהן
ימשיכו להחזיק בעתיד.

⚠️ **רוב המטבעות ב-Pump.fun מאבדים את כל ערכם**. אסטרטגיה
"רגילה" של buy-and-hold תהיה הפסדית קטסטרופית.

⚠️ **השוק לומד**. אם אסטרטגיה תהיה רווחית, סוחרים אחרים יזהו
ויעתיקו, ויבטלו את האדג'.

⚠️ **הסימולטור הוא כלי מחקר, לא ייעוץ פיננסי**. הביצועים
האמיתיים יהיו תמיד גרועים יותר מהביצועים בסימולטור (אלא
אם המודל מאוד שמרני בהנחות slippage/MEV).

---

## נספח א': זמן עיבוד משוער

ל-90 ימים של דאטה (~1.8M טוקנים, ~50GB raw):

| שלב | זמן משוער | משאבים |
|------|------------|---------|
| Ingestion מ-Bitquery | 12-24 שעות | tier premium נדרש |
| Parsing + ETL | 4-8 שעות | 32GB RAM, 500GB SSD |
| Feature engineering | 2-4 שעות | פייתון רב-תהליכי |
| Statistical analysis | 30 דק' - 2 שעות | pandas + numpy |
| Backtesting (per strategy) | 5-30 דק' | event-driven sim |
| Total | **~2-3 ימים** | one-time setup |

לאחר הסטאפ הראשוני, עדכון יומי לוקח ~30 דק'.

## נספח ב': מקורות API מומלצים

| מקור | יתרון | חיסרון | מחיר |
|------|---------|----------|-------|
| **Bitquery** | GraphQL נוח, היסטוריה מלאה | rate limits | חינם 10K/month, $99 unlimited |
| **Helius** | RPC מהיר, indexer טוב | חסר בחלק מהמטריקות | $99/month |
| **Shyft** | API ייעודי ל-Solana | קטן יחסית | חינם tier |
| **Dune Analytics** | SQL נוח, dashboards | dataset מעוכב | חינם tier |
| **Birdeye** | מטריקות מוכנות | יקר | $99-499/month |

---

## סיכום והצעדים הבאים

המסמך הזה מהווה את הבסיס התאורטי. השלבים הבאים:

1. ✅ **תאוריה** - מסמך זה (הושלם)
2. ⏭️ **PoC ingestion** - script שמושך 1-7 ימים מ-Bitquery
3. ⏭️ **Feature engineering** - עיבוד לטבלת `threshold_events`
4. ⏭️ **Statistical analysis** - חישוב P_continuation לכל cell
5. ⏭️ **Backtester** - הרצת אסטרטגיות בסיס
6. ⏭️ **דוח ראשוני** - האם יש אדג' בכלל?
7. ⏭️ **Paper trading** - הרצה בזמן אמת בלי כסף
8. ⏭️ **Production** (אם השלבים הקודמים הצליחו)

**המלצה**: לא לעבור לשלב 7 לפני שהסטטיסטיקה משלב 4 ברורה,
ולא לשלב 8 לעולם בלי הרבה paper trading מוצלח.
