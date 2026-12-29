---
"@tuttiai/core": patch
---

The final-answer call and the structured-output retry calls now count towards the run's budget. Their usage reached the reported token totals but not the `TokenBudget`, so the cost recorded for daily and monthly caps (and carried across a pause) undercounted every run that needed either call.
