# Builds src/core/courses/football-match.json. Run: python3 football-match.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

URL1 = "https://www.football-data.co.uk/mmz4281/2223/E0.csv"
URL2 = "https://www.football-data.co.uk/mmz4281/2324/E0.csv"
SPAIN = "https://www.football-data.co.uk/mmz4281/2324/SP1.csv"

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_matches.csv")
print(df.shape)
print(df[["Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG", "FTR"]].head())
print(df["FTR"].value_counts(normalize=True).round(3))
print(f"Goals a match: home {df['FTHG'].mean():.2f}, away {df['FTAG'].mean():.2f}")
df["FTR"].value_counts().to_csv("results.csv")
'''
BASE = '''
import json
import pandas as pd

df = pd.read_csv("raw_matches.csv")
test = df[df["season"] == 2324]
right = (test["FTR"] == "H").mean() * 100
print(f"Always say home win: {right:.1f}% right on {len(test)} matches")
json.dump({"home_always": round(right, 1)}, open("baseline.json", "w"))
'''
SHOTS = '''
import json
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score

df = pd.read_csv("raw_matches.csv")
train = df[df["season"] == 2223]
test = df[df["season"] == 2324]
inputs = ["HST", "AST"]
model = LogisticRegression(max_iter=1000)
model.fit(train[inputs], train["FTR"])
right = accuracy_score(test["FTR"], model.predict(test[inputs])) * 100
print(f"From shots on target: {right:.1f}% right")
json.dump({"shots_accuracy": round(right, 1)}, open("shots.json", "w"))
'''
FORM = '''
import pandas as pd

df = pd.read_csv("raw_matches.csv")
df["Date"] = pd.to_datetime(df["Date"], dayfirst=True)
df = df.sort_values("Date").reset_index(drop=True)
home = pd.DataFrame({"match": df.index, "team": df["HomeTeam"], "side": "home"})
home["points"] = df["FTR"].map({"H": 3, "D": 1, "A": 0})
home["goal_diff"] = df["FTHG"] - df["FTAG"]
away = pd.DataFrame({"match": df.index, "team": df["AwayTeam"], "side": "away"})
away["points"] = df["FTR"].map({"H": 0, "D": 1, "A": 3})
away["goal_diff"] = df["FTAG"] - df["FTHG"]
games = pd.concat([home, away]).sort_values("match")
games["form"] = games.groupby("team")["points"].transform(lambda s: s.shift(1).rolling(5, min_periods=1).mean())
games["goal_form"] = games.groupby("team")["goal_diff"].transform(lambda s: s.shift(1).rolling(5, min_periods=1).mean())
wide = games.pivot(index="match", columns="side", values=["form", "goal_form"])
wide.columns = [f"{side}_{name}" for name, side in wide.columns]
df = df.join(wide).dropna(subset=wide.columns)
print(df[["HomeTeam", "AwayTeam", "home_form", "away_form", "FTR"]].tail())
df.to_csv("matches.csv", index=False)
games.groupby("team").tail(5).groupby("team")[["points", "goal_diff"]].mean().to_csv("team_form.csv")
'''
MODEL = '''
import json
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score

df = pd.read_csv("matches.csv")
inputs = ["home_form", "away_form", "home_goal_form", "away_goal_form"]
train = df[df["season"] == 2223]
test = df[df["season"] == 2324]
model = LogisticRegression(max_iter=1000)
model.fit(train[inputs], train["FTR"])
guesses = model.predict(test[inputs])
right = accuracy_score(test["FTR"], guesses) * 100
print(f"From form: {right:.1f}% right on {len(test)} matches")
print(pd.Series(guesses).value_counts())
json.dump({"form_accuracy": round(right, 1)}, open("model.json", "w"))
'''
MIX = '''
from sklearn.metrics import confusion_matrix

labels = ["H", "D", "A"]
print(pd.DataFrame(confusion_matrix(test["FTR"], guesses, labels=labels), index=labels, columns=labels))
'''
BOOK = '''
favourite = test[["AvgH", "AvgD", "AvgA"]].idxmin(axis=1).str[-1]
print(f"The betting favourite: {(favourite == test['FTR']).mean() * 100:.1f}% right")
'''
MINE = '''
teams = pd.read_csv("team_form.csv", index_col="team")
home_team, away_team = "Arsenal", "Man City"
match = pd.DataFrame([[teams.loc[home_team, "points"], teams.loc[away_team, "points"], teams.loc[home_team, "goal_diff"], teams.loc[away_team, "goal_diff"]]], columns=inputs)
for result, chance in zip(model.classes_, model.predict_proba(match)[0]):
    print(f"{result}: {chance * 100:.0f}%")
'''
SPAIN1 = f'''
import pandas as pd

df = pd.read_csv("{SPAIN}")
print(f"{{len(df)}} matches in Spain's top league, 2023-24")
print(df["FTR"].value_counts(normalize=True).round(3))
favourite = df[["AvgH", "AvgD", "AvgA"]].idxmin(axis=1).str[-1]
print(f"Always say home win: {{(df['FTR'] == 'H').mean() * 100:.1f}}% right")
print(f"The betting favourite: {{(favourite == df['FTR']).mean() * 100:.1f}}% right")
df.to_csv("spain.csv", index=False)
'''

SPAIN2 = '''
print(f"Goals a match: home {df['FTHG'].mean():.2f}, away {df['FTAG'].mean():.2f}")
'''

m1 = {"title": "Get two seasons of matches", "goal": "By the end of this part you will have raw_matches.csv: every Premier League match of 2022-23 and 2023-24, with its score, its shots and its betting odds.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 10 lines.",
      f'''
import pandas as pd

print("Downloading two Premier League seasons...")
first = pd.read_csv("{URL1}")
first["season"] = 2223
second = pd.read_csv("{URL2}")
second["season"] = 2324
df = pd.concat([first, second])
df.to_csv("raw_matches.csv", index=False)
print(f"Saved {{len(df)}} matches to raw_matches.csv")
''',
      "Every Premier League match, from football-data.co.uk. FTHG and FTAG are the full-time goals of the home and away team; FTR is the result: H (home win), D (draw) or A (away win). HST and AST are shots on target. AvgH, AvgD and AvgA are the average betting odds before kick-off."),
    R("Download the matches", "fetch_data.py", "Now the data is in your folder as raw_matches.csv.", ex("fetch"), "raw_matches.csv"),
    W("Look at the matches", "look.py", "Before a model, you look: how many matches, how they end, how many goals.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`value_counts(normalize=True)` gives each result's share instead of a count. `round(3)` keeps 3 decimals.",
      blanks=blank(LOOK, ('print(df["FTR"].value_counts(normalize=True).round(3))', 'print(df["FTR"].___(normalize=True).round(3))')),
      think="Which method counts how many rows have each value?"),
    R("Look at the matches", "look.py", "How do matches end?", ex("look"), "results.csv",
      guess=("Out of every 100 matches, how many do you think the home team wins?", ["About 33: a third each", "About 47", "About 70"], 1, ex("look_guess", ""))),
]}

m2 = {"title": "The guess to beat", "goal": "By the end of this part you will have a baseline: the score of always saying the home team wins, on the 2023-24 season.", "steps": [
    W("Always say home win", "baseline.py", "Train on one season, test on the next, as you would for real: you predict matches that haven't happened yet. First the simplest guess.",
      "Some lines in colour. The tab of baseline.py shows no white dot.", BASE,
      "`test[\"FTR\"] == \"H\"` is True for each home win. The mean of True and False is the share of True: how often 'home win' is right."),
    R("Score the baseline", "baseline.py", "Any model must beat this.", ex("base"), "baseline.json",
      recall=("Why test on 2023-24 and train on 2022-23, not a random mix?", ["It is faster", "You predict the future from the past: a model must not see later matches", "Random is not allowed"], 1, "In football you only ever know the past. Testing on a later season is how the model will be used.")),
]}

m3 = {"title": "A score that is too good", "goal": "By the end of this part you will have trained a model on shots on target, seen a great score, and found why it can't be used.", "steps": [
    W("Predict from shots on target", "shots.py", "Teams that shoot on target more often win. Try it: a logistic regression from each side's shots on target.",
      "Some lines in colour, with a word in place of the ___. The tab of shots.py shows no white dot.", SHOTS,
      "`LogisticRegression` picks one of the three results and learns how each input pushes towards each one. `max_iter=1000` gives it time to settle.",
      blanks=blank(SHOTS, ('model.fit(train[inputs], train["FTR"])', 'model.___(train[inputs], train["FTR"])')),
      think="Which method trains a scikit-learn model?"),
    R("Score the shots model", "shots.py", "Compare with always saying home win.", ex("shots"), "shots.json",
      guess=("Always saying home win is right 46.1% of the time. From shots on target, how often will the model be right?", ["About 46%: no better", "About 64%", "About 95%"], 1, ex("shots_guess", "")),
      recall=("Why can't you use this model to bet on next Saturday's match?", ["It is too slow", "Shots on target are counted during the match: before kick-off you don't have them", "It needs more seasons"], 1, "That is a leak: an input you only know after the answer. The score looks great and means nothing for prediction.")),
]}

m4 = {"title": "Form: only what you know before kick-off", "goal": "By the end of this part you will have each team's form, its points and goal difference over its last 5 matches, counted only from matches before this one.", "steps": [
    W("Work out each team's form", "form.py", "Fans say a team is in form. Make it a number: the average points over the last 5 matches (3 for a win, 1 for a draw), and the goal difference too.",
      "Some lines in colour, with a word in place of the ___. The tab of form.py shows no white dot.", FORM,
      "home and away make one row per team per match: 3 points for a win, 1 for a draw, and the goal difference from that team's side. `groupby(\"team\")` takes each team's matches in order. `shift(1)` moves them down one row, so a match sees only the ones before it. `rolling(5, min_periods=1).mean()` averages the last 5, or as many as there are early in the season. `pivot` puts the home and away form back on one row per match, named home_form, away_form and so on; `join` adds them to the matches, and `dropna` drops a team's first match, which has no form yet. team_form.csv keeps each team's latest form.",
      blanks=blank(FORM, ('games["form"] = games.groupby("team")["points"].transform(lambda s: s.shift(1).rolling(5, min_periods=1).mean())', 'games["form"] = games.groupby("team")["points"].transform(lambda s: s.shift(1).___(5, min_periods=1).mean())')),
      think="Which pandas method makes a window over the last few rows?", search="pandas rolling"),
    R("Work out the form", "form.py", "Read the last matches: the form of each side, then the result.", ex("form"), "matches.csv"),
    W("Predict from form", "model.py", "The same model as for shots, with inputs you have before kick-off.",
      "Some lines in colour. The tab of model.py shows no white dot.", MODEL,
      "The same split: 2022-23 to train, 2023-24 to test. The last two lines count which result the model picks how often."),
    R("Score the form model", "model.py", "Compare with the baseline and with the shots.", ex("model"), "model.json",
      guess=("Form is known before kick-off. How will it score?", ["Better than shots: about 70%", "Just above home win: about 48%", "Below home win"], 1, ex("model_guess", ""))),
]}

m5 = {"title": "The leak you can't see", "goal": "By the end of this part you will have made the most common time-data mistake on purpose: a form that includes the match itself.", "steps": [
    C("Forget the shift", "form.py", "An experiment: take the shift(1) out of the form line. Then a match's form counts its own result.",
      "The form line no longer has shift(1). The tab shows no white dot.",
      'games["form"] = games.groupby("team")["points"].transform(lambda s: s.shift(1).rolling(5, min_periods=1).mean())',
      'games["form"] = games.groupby("team")["points"].transform(lambda s: s.rolling(5, min_periods=1).mean())'),
    R("Work out the form without the shift", "form.py", "Look at the form numbers: they now know the result.", ex("form_leak"), "matches.csv"),
    C("Name the leaky run", "model.py", "So you can tell the runs apart: the print now says leaky form.",
      "The print line now says From leaky form. The tab shows no white dot.",
      'print(f"From form: {right:.1f}% right on {len(test)} matches")', 'print(f"From leaky form: {right:.1f}% right on {len(test)} matches")'),
    R("Score the form model again", "model.py", "Compare with 48.5%.", ex("model_leak"), "model.json",
      guess=("The form now counts the match it predicts. What happens to the score?", ["It stays about 48%", "It jumps well above 60%"], 1, ex("model_leak_guess", ""))),
    C("Put the shift back", "form.py", "Back to the honest form: only matches before this one.",
      "The form line has shift(1) again. The tab shows no white dot.",
      'games["form"] = games.groupby("team")["points"].transform(lambda s: s.rolling(5, min_periods=1).mean())',
      'games["form"] = games.groupby("team")["points"].transform(lambda s: s.shift(1).rolling(5, min_periods=1).mean())'),
    R("Work out the honest form", "form.py", "matches.csv is honest again.", ex("form_back"), "matches.csv"),
    C("Name the honest run", "model.py", "The print says form again.",
      "The print line says From form again. The tab shows no white dot.",
      'print(f"From leaky form: {right:.1f}% right on {len(test)} matches")', 'print(f"From form: {right:.1f}% right on {len(test)} matches")'),
    R("Score the honest model", "model.py", "The score you can trust.", ex("model_back"), "model.json"),
]}

m6 = {"title": "Draws, and the bookmakers", "goal": "By the end of this part you will know which results your model misses, and how it compares with the betting odds.", "steps": [
    W("See which results it mixes up", "model.py", "A confusion matrix: for each real result (a row), how many matches the model guessed as each result (a column).",
      "Some more lines in colour. The tab shows no white dot.", MIX,
      "Right guesses are on the diagonal, from top left. labels puts the rows and columns in the order home win, draw, away win."),
    R("Read the mix-ups", "model.py", "Look at the D row and the D column.", ex("mix"), "model.json",
      guess=("Out of 82 draws in 2023-24, how many do you think the model calls right?", ["About 4", "About 40", "About 80"], 0, ex("mix_guess", ""))),
    W("Ask the bookmakers", "model.py", "The betting odds are set by people paid to predict matches. The lowest odds is their favourite. How often is it right?",
      "Some more lines in colour. The tab shows no white dot.", BOOK,
      "`idxmin(axis=1)` gives, for each row, the name of the column with the lowest odds: AvgH, AvgD or AvgA. `.str[-1]` keeps its last letter: H, D or A, like FTR."),
    R("Score the bookmakers", "model.py", "Compare their score with your model's.", ex("book"), "model.json",
      guess=("Who do you think does better on 2023-24?", ["Your form model", "The bookmakers", "The same"], 1, ex("book_guess", "")),
      recall=("What do the bookmakers know that your model doesn't?", ["Nothing", "Injuries, team news, transfers, and years of every team's results", "The final score"], 1, "Form over 5 matches is a small part of what makes a result. More, better inputs is how models improve.")),
    C("Give your model the odds", "model.py", "An experiment: the odds are known before kick-off, so they are fair inputs. Add the home and away odds to the form.",
      "The inputs line now ends with AvgH and AvgA. The tab shows no white dot.",
      'inputs = ["home_form", "away_form", "home_goal_form", "away_goal_form"]', 'inputs = ["home_form", "away_form", "home_goal_form", "away_goal_form", "AvgH", "AvgA"]'),
    R("Score form and odds together", "model.py", "Does your model now beat the bookmakers?", ex("odds"), "model.json",
      guess=("Form and the bookmakers' odds together. How will it score against the bookmakers' 58.6%?", ["Above 58.6%: it has both", "A little below 58.6%"], 1, ex("odds_guess", ""))),
    C("Back to form only", "model.py", "Back to form only, for your own predictions: team_form.csv has no odds for a match you make up.",
      "The inputs line has the four form columns again. The tab shows no white dot.",
      'inputs = ["home_form", "away_form", "home_goal_form", "away_goal_form", "AvgH", "AvgA"]', 'inputs = ["home_form", "away_form", "home_goal_form", "away_goal_form"]'),
    R("Score form only again", "model.py", "48.5% again.", ex("odds_back"), "model.json"),
]}

m7 = {"title": "Predict a match you care about", "goal": "By the end of this part you will have asked your model for the chances of any match, with your own teams.", "steps": [
    W("Ask for the chances", "model.py", "A model gives more than one answer: a chance for each result. Ask it about a match between two teams, from their latest form.",
      "Some more lines in colour. The tab shows no white dot.", MINE,
      "team_form.csv has each team's points and goal difference over its last 5 matches. `predict_proba` gives a chance for each result, in the order of `model.classes_`: A, D, H."),
    R("Predict Arsenal against Man City", "model.py", "Read the three chances: do they add up to 100%?", ex("mine"), "model.json"),
    C("Pick your own teams", "model.py", "Your own experiment: put the match you want, with the names as they are in the data. Here, Liverpool at home to Chelsea.",
      "The teams line now names your two teams. The tab shows no white dot.",
      'home_team, away_team = "Arsenal", "Man City"', 'home_team, away_team = "Liverpool", "Chelsea"'),
    R("Predict your match", "model.py", "Is the home side the favourite?", ex("mine2"), "model.json"),
]}

m8 = {"title": "Do it again on new data: Spain's league", "goal": "By the end of this part you will have checked, with less help, if home advantage and the bookmakers work the same in Spain.", "steps": [
    W("Load La Liga", "spain.py", "New data: every match of Spain's top league in 2023-24, from the same site with the same columns.",
      "Some lines in colour, with a word in place of the ___. The tab of spain.py shows no white dot.", SPAIN1,
      "The same columns as the Premier League: FTR for the result, AvgH, AvgD and AvgA for the odds.",
      blanks=blank(SPAIN1, ('favourite = df[["AvgH", "AvgD", "AvgA"]].idxmin(axis=1).str[-1]', 'favourite = df[["AvgH", "AvgD", "AvgA"]].___(axis=1).str[-1]')),
      think="Which method gives the name of the column with the smallest value?"),
    R("Score Spain's baselines", "spain.py", "Compare with England: home win 46.1%, bookmakers 58.6%.", ex("spain"), "spain.csv",
      guess=("How do you think home advantage in Spain compares with England?", ["Bigger", "Smaller", "The same"], 1, ex("spain_guess", "")),
      recall=("What did you do again, with less help?", ["Trained a network", "Measured a baseline and the bookmakers on new data before any model", "Nothing new"], 1, "A baseline first, on any new data: it tells you what a model has to beat.")),
    W("Count Spain's goals", "spain.py", "Your own check: do home teams in Spain score more, as in England?",
      "One more line in colour. The tab shows no white dot.", SPAIN2,
      "The same line as in look.py, on the Spanish matches."),
    R("Count Spain's goals", "spain.py", "Compare with England: home 1.72, away 1.35.", ex("spain_goals"), "spain.csv"),
]}

course = {
    "idea": {
        "title": "Who Wins the Match?",
        "pitch": "Predict Premier League results from each team's form, catch two leaks that make a model look brilliant, and see if you can beat the bookmakers.",
        "whyItFits": "Football is a hard, honest test: home advantage is a strong baseline, the obvious inputs leak the answer, and the bookmakers are a real opponent. You learn to predict the future only from the past.",
        "skillsTaught": ["Splitting by time", "Finding a leak", "Features from the past only", "Logistic regression", "Chances, not only answers", "Comparing with experts"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that load two Premier League seasons, beat 'home always wins' by a little, show two leaks, read which results are hard, compare with the bookmakers, give the chances of any match, and check Spain.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Who Wins the Match?"},
            {"kind": "table", "label": "Home win, form, bookmakers"},
            {"kind": "table", "label": "Which results it mixes up"},
            {"kind": "table", "label": "The chances of your match"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6, m7, m8],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
