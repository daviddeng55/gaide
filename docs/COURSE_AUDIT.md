# Course audit (3 Dec 2026)

I read all 17 courses as a beginner would and ran every step. I used the app's packages (pandas 3, transformers 5.24.1) and also ran `npm run check:courses`.
Severity: **High** = the learner is misled or sees text that does not match the output. **Medium** = a wrong fact or number. **Low** = wording or a weak point.
**FIXED** = fixed on this branch (`fix/course-audit`), one commit per course. **OPEN** = not fixed yet.

**Update 2026-12-27 (`polish/public`):** Spotify Genres is hidden from the start page: its two High items need parts 2 and 7 written again. Spam Catcher's chapters 6 and 7 (no steps) are gone. The small wording items marked FIXED below on that date are done; the rest is still open.

## Across all courses

- **Medium, OPEN:** Most courses pick settings (depth, k, threshold, ratio columns) by looking at the test score. Only car-mpg (step 42) and spam-filter (chapter 2) teach a validation set.
- **Medium, OPEN:** The checker only checks decimals and percents. It missed spam-filter step 21 ("40 mistakes…") and the clothes-images line counts. Whole numbers and "N lines" claims are not checked.
- **Low, OPEN:** Many baselines use the mean, scored with MAE (the median is the best constant for MAE). Many baselines are also computed on all rows, not on the training rows.
- **Low, FIXED 2026-12-27:** Some courses named other courses ("as for Pokémon", "Spam Catcher's data"), which a learner may not have done. Two are left that say "if you did it".
- **Low, partly FIXED:** Some steps say "words" when the blank is one word, or "a word" when there are two blanks.
- All dataset downloads worked. Every run step exited without error.

## spam-filter (Spam Catcher)
- **High, FIXED:** Step 21 showed step 90's output ("40 mistakes on 3876…"). Chapter 4 reused the expects key `mistakes`. Step 90 now uses `cv_mistakes`, and step 21's text is back (checked against the real output).
- **Medium, FIXED 2026-12-27 (chapters taken out):** Chapters 6 (Ship it) and 7 (Write-up) have no steps. Chapter 2 part 4 says "Chapter 7 puts it in your project's write-up". The idea says 4 hours; the chapters add up to 23.
- **Low, FIXED:** Step 103 said "a word" for two blanks. Step 6 made the label counts read like the first 5 messages.
- **Low, OPEN:** Step 58 says the 0.4-point gap "isn't luck" on 4 of 5 folds. Step 113 says the model "knows what subscribe to my channel means" (too strong). The frozen model's YouTube score (51.7%) is below the word filter's (59.8%), and the course never says so.

## spotify-genres (older, AI-written style; no builder)
- **High, OPEN:** Part 7 says depth 8 "fixes overfitting". The run shows no overfitting: test accuracy is flat from depth 3 (94.9%) to depth 15 (95.4%). The step 44 recall ("heavy overfitting seen at depth 15") is false. The "tuned" forest (94.9%) is below the default forest (95.6%), and the course never says so. Step 42's look ("plateau around depth 8 to 10") is also wrong.
- **High, OPEN:** Part 2 does the same job twice. Steps 9 and 10 both compute the baseline. Steps 11 and 12 both split the data and save two JSON files.
- **Medium, OPEN:** Step 7's why says the genres are equal. The output is 867 / 842 / 232. Duplicates are dropped across all 114 genres before the filter, so 77% of metal is lost.
- **Medium, OPEN:** Step 15 says "Three new lines" (the code has 5). Step 23 says the grid shows values, but it shows colours only, yet step 24 asks for "the largest number". The idea promises a Jupyter notebook, a correlation heatmap and imbalance handling. None is built.
- **Low, OPEN:** Step 36 "how much accurate" (should be "how much more accurate"). Step 38 "A image". Blanks that need `()` typed (steps 3, 8, 48). Step 25 shows hip-hop→metal (3 songs), not the biggest mistake. Step 51 says "tuned".

## watch-next
- **High, FIXED:** The step 8 guess asked for the lowest weight, with answer "the". "the" has the highest weight (0.63). The question now asks for the highest weight.
- **Low, FIXED/OPEN:** Fixed: step 33's blank wording. Fixed 2026-12-27: steps 27 and 31 named other courses.

## olympic-sport
- **Medium, FIXED:** The step 12 guess said "Better, about 66%". The run gives 53.6%.
- **Low, OPEN:** Step 11 says "as for Pokémon". Step 26 drops rows without age, so the test set changes between scores.

## everest
- **Medium, FIXED:** The course read "hired" as "hired help". In the data, it means the climber is paid staff, like a Sherpa guide (64% reach the top against 31%). Steps 13, 22 and 25 are fixed, and so is the bar order in step 22 (year 0.141, then hired 0.132).
- **Low, OPEN:** Step 5 says "Words become numbers", but only sex does. Step 15 says the tree "learned by heart" at 87%, not 100%. Step 33's chess baseline uses test_y. Step 20 says "mistakes cancel out", which overstates.

## pokemon-groups
- **Medium, FIXED:** Step 16 talked about the food part (still to come) in the past tense. Step 11's blank wording is fixed too.
- Checked: PC1 runs from weak to strong (all loadings are positive).

## rain-tomorrow
- **Medium, FIXED:** Step 3 said date is "object". pandas 3 prints `str`. Step 30's blank wording is fixed too.
- **Medium, OPEN:** Part 5 says "more inputs can make it worse" from 72.5% → 70.6% on 364 days (about 7 days: noise). Month 1..12 in a linear model can't show that December is next to January.

## space-rocks
- **Medium, FIXED:** log10 "is its number of digits" (10 grams is 1) now says it counts zeros. "2 meteorites in 100 seen falling" is now 3 (the baseline is 96.7% Found).
- **Low, OPEN:** Step 15 "(Iron, IIIAB…)" reads as two classes. "Stony" includes stony-irons. The step 29 recall names the spam line.

## football-match
- **Medium, FIXED:** Step 16 said "From form: 70.6%". After step 15 the line prints "From leaky form". Step 22 said a draw is "never" the likeliest result, but the model says D 35 times.
- **Low, OPEN:** Step 9 says "words" for one blank. Step 9's explain says rolling(5), but min_periods=1 lets early rows use fewer games.

## ramen-rating
- **Medium, OPEN:** Step 21's explain says the top text line is the variety only. Since step 15 it is the full text; step 22 then builds it.
  - Suggested text: "For now its text is the variety only: the next step builds it like the line at the top."
- **Low, OPEN:** Step 5 "an average of 3 is luck" should say "of only 3 ramen". Step 19 goes back to 5 with no reason given (min_df=2 scored better). Step 16 says "brands lead" but from_canada is a country. Step 1 lists the styles but leaves some out.

## car-mpg (no builder)
- **Medium, OPEN:** Steps 3, 4 and 23 say "object". pandas 3 prints `str` for origin and name (checked).
- **Low, OPEN:** The step 14 recall promises a weight comparison in part 5 that never comes. The inputs are collinear. Good point: step 42 teaches the validation-set caveat.

## clothes-images (no builder)
- **Medium, OPEN:** The line counts are wrong (I counted them with a script):
  - step 20 says "Twenty-one", the code has 23;
  - step 34 says "Fourteen", the code has 13;
  - step 37 says "Seventeen", the code has 16;
  - step 39 says "Twenty-two", the code has 21.
- **Low, OPEN:** Step 21 says "light squares off the diagonal". With Blues, the mix-ups are the darker squares. Checked: "Shirt guessed as Pullover, 140 times" is correct.

## hero-villain
- **Low, OPEN:** Step 18 says "The gap is gone". 73.7% vs 69.7% is still 4 points (it was about 29), so "almost gone" is closer. Feature importance favours number columns: hiding APPEARANCES costs only 0.7 points, and the course does not explain this.

## earth-from-space
- **Low, OPEN:** Step 34 says "words" for the numbers 64 and 3. Step 10 says "numbers" for one blank. It names the Clothes course.

## plot-writer
- **Low, OPEN:** Steps 16 and 17 say "words" for one blank. Step 32 says "words and numbers" for 1 + 1. There is no held-out loss, so "a little better" (step 24) uses the training loss only. Checked: every sample text matches the run.

## swift-eras
- **Low, OPEN:** Step 11 says "words" for one blank. Step 31 says the columns are 1 or 0, but sugarpercent and pricepercent are 0–1 shares. Step 33's baseline is the mean, with MAE, on all rows. Checked: the top 3 features match.

## diamonds
- **Low, OPEN:** The data has house prices capped at 500,001, and the course doesn't say so. Everything else matches the run; the ML explanations are correct.
