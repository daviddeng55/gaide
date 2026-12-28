# Builds src/core/courses/everest.json. Run: python3 build.py <out.json> <expects.json>
import json, sys

URL = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2020/2020-09-22/members.csv"
CHESS = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2024/2024-10-01/chess.csv"
E = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}
def ex(key, fallback="It runs with no error."):
    return E.get(key, fallback)


import re as _re
_WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five".split()
def _count(expect, code):
    """The "N lines in colour" in a write step's text, counted from its code (blank lines too, as the editor shows them)."""
    n = len(code.strip("\n").split("\n"))
    return _re.sub(r"^\S+?(?=( more)? lines? in colour)", _WORDS[n].capitalize(), expect)

def W(title, file, why, expect, code, explain, blanks=None, think=None, search=None):
    s = {"type": "write", "title": title, "file": file, "why": why, "expect": _count(expect, code), "code": code.strip("\n"), "explain": explain}
    if blanks: s["blanks"] = blanks.strip("\n"); s["think"] = think
    if search: s["search"] = search
    return s

def G(title, file, why, expect, code, explain):
    return {"type": "given", "title": title, "file": file, "why": why, "expect": expect, "code": code.strip("\n"), "explain": explain}

def R(title, file, why, expect, makes, guess=None, look=None, recall=None):
    s = {"type": "run", "title": title, "file": file, "why": why, "expect": expect, "makes": makes}
    if look: s["look"] = look
    if recall:
        q, c, a, e = recall
        s.update({"recall": q, "recallChoices": c, "recallAnswer": a, "recallExplain": e})
    if guess:
        q, c, a, e = guess
        s["guess"] = {"question": q, "choices": c, "answer": a, "explain": e}
    return s

def C(title, file, why, expect, replaces, line):
    return {"type": "change", "title": title, "file": file, "why": why, "expect": expect, "replaces": replaces, "line": line}

def blank(code, *pairs):
    """The code with each (old, new) swapped in, for "blanks"."""
    for old, new in pairs:
        assert old in code, old
        code = code.replace(old, new, 1)
    return code

SPLIT = 'train_x, test_x, train_y, test_y = train_test_split(x, y, test_size=0.25, random_state=42)'
FEATURES = '''
df = pd.read_csv("clean_climbers.csv")
x = pd.get_dummies(df[["year", "age", "male", "oxygen_used", "hired", "solo", "season", "peak"]], columns=["season", "peak"]).astype(int)
y = df["success"].astype(int)
'''

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_climbers.csv")
print(df.shape)
print(df[["peak_name", "year", "season", "age", "oxygen_used", "success"]].head())
print(f"Reached the top: {df['success'].mean() * 100:.1f}%")
print(df["peak_name"].value_counts().head(5))
print(df[["age", "sex", "peak_name"]].isna().sum())
print(df.groupby("oxygen_used")["success"].mean().round(3))
df.groupby("oxygen_used")["success"].mean().to_csv("oxygen.csv")
'''
CLEAN = '''
import pandas as pd

df = pd.read_csv("raw_climbers.csv")
df = df.dropna(subset=["age", "sex", "peak_name"])
df = df[df["season"] != "Unknown"]
df["male"] = (df["sex"] == "M").astype(int)
top = ["Everest", "Cho Oyu", "Ama Dablam", "Manaslu"]
df["peak"] = df["peak_name"].where(df["peak_name"].isin(top), "Other")
print(f"{len(df)} climbers left")
print(df["peak"].value_counts())
df.to_csv("clean_climbers.csv", index=False)
'''
BASE = '''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
''' + FEATURES + SPLIT + '''
print(f"{len(train_x)} climbers to learn from, {len(test_x)} to test on, {x.shape[1]} columns")
right = (test_y == 0).mean() * 100
print(f"Always say they don't make it: {right:.1f}% right")
json.dump({"baseline_accuracy": round(right, 1)}, open("baseline.json", "w"))
'''
TREE1 = '''
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier, export_text
from sklearn.metrics import accuracy_score
''' + FEATURES + SPLIT
TREE2 = '''
tree = DecisionTreeClassifier(max_depth=1, random_state=0)
tree.fit(train_x, train_y)
train_right = accuracy_score(train_y, tree.predict(train_x)) * 100
test_right = accuracy_score(test_y, tree.predict(test_x)) * 100
print(export_text(tree, feature_names=list(x.columns)))
print(f"Depth {tree.get_depth()}: {train_right:.1f}% right on the training climbers, {test_right:.1f}% on the test")
with open("tree_rules.txt", "w") as f:
    f.write(export_text(tree, feature_names=list(x.columns)))
'''
LEAK = '''
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier
from sklearn.metrics import accuracy_score
''' + FEATURES + '''x["highpoint"] = df["highpoint_metres"].fillna(0)
''' + SPLIT + '''
tree = DecisionTreeClassifier(max_depth=3, random_state=0)
tree.fit(train_x, train_y)
cheat = accuracy_score(test_y, tree.predict(test_x)) * 100
print(f"With the highest point they reached: {cheat:.1f}% right")
pd.Series({"cheat_accuracy": cheat}).to_csv("cheat.csv")
'''
FOREST = '''
import json
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score
''' + FEATURES + SPLIT + '''
forest = RandomForestClassifier(n_estimators=100, min_samples_leaf=20, random_state=0)
forest.fit(train_x, train_y)
right = accuracy_score(test_y, forest.predict(test_x)) * 100
print(f"Forest of 100 trees: {right:.1f}% right")
json.dump({"forest_accuracy": round(right, 1)}, open("forest.json", "w"))
'''
IMPORT = '''
importance = pd.Series(forest.feature_importances_, index=x.columns).sort_values()
print(importance.tail(6).round(3))
importance.tail(10).plot.barh(title="What decides who reaches the top")
plt.tight_layout()
plt.savefig("importance.png")
'''
MINE = '''
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
''' + FEATURES + '''forest = RandomForestClassifier(n_estimators=100, min_samples_leaf=20, random_state=0)
forest.fit(x, y)
plan = {
    "year": 2019,
    "age": 25,
    "male": 1,
    "oxygen_used": 1,
    "hired": 0,
    "solo": 0,
    "season": "Spring",
    "peak": "Everest",
}
mine = pd.get_dummies(pd.DataFrame([plan]), columns=["season", "peak"]).reindex(columns=x.columns, fill_value=0)
chance = forest.predict_proba(mine)[0, 1] * 100
print(f"Your chance of reaching the top: {chance:.0f}%")
with open("my_chance.txt", "w") as f:
    f.write(f"{plan}\\n{chance:.0f}%\\n")
'''
CHESS1 = f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier, export_text
from sklearn.metrics import accuracy_score

df = pd.read_csv("{CHESS}")
df = df.drop_duplicates("game_id")
df = df[df["winner"] != "draw"]
df["white_won"] = (df["winner"] == "white").astype(int)
df["difference"] = df["white_rating"] - df["black_rating"]
print(f"{{len(df)}} games, white won {{df['white_won'].mean() * 100:.1f}}%")
df.to_csv("clean_games.csv", index=False)
'''
CHESS2 = '''
x = df[["white_rating", "black_rating", "difference"]]
y = df["white_won"]
train_x, test_x, train_y, test_y = train_test_split(x, y, test_size=0.25, random_state=42)
baseline = max(test_y.mean(), 1 - test_y.mean()) * 100
tree = DecisionTreeClassifier(max_depth=2, random_state=0)
tree.fit(train_x, train_y)
right = accuracy_score(test_y, tree.predict(test_x)) * 100
print(f"Baseline: {baseline:.1f}% right. Tree: {right:.1f}% right")
print(export_text(tree, feature_names=list(x.columns)))
json.dump({"chess_accuracy": round(right, 1)}, open("chess.json", "w"))
'''

m1 = {"title": "Get the climbers", "goal": "By the end of this part you will have clean_climbers.csv: 73,007 real climbers on Himalayan peaks from 1905 to 2019, and you will know the one thing that most changes who reaches the top.", "steps": [
    G("Write the download script", "fetch_data.py",
      "You get the data once and keep a copy in your folder. Every later script reads the copy: no wait, no internet.",
      "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the climbers...")
df = pd.read_csv(url)
df.to_csv("raw_climbers.csv", index=False)
print(f"Saved {{len(df)}} climbers to raw_climbers.csv")
''',
      "This is the Himalayan Database: every climber on every expedition to the big Nepal peaks since 1905, kept by the journalist Elizabeth Hawley for over 50 years, and shared by the TidyTuesday project. One row is one climber on one expedition."),
    R("Download the climbers", "fetch_data.py", "Now the data is in your folder as raw_climbers.csv (about 9 MB).", ex("fetch"), "raw_climbers.csv"),
    W("Look at the climbers before you use them", "look.py",
      "Before a model, you look: how many climbers, how many reached the top, which peaks, what is missing, and one first question for the data.",
      "Eleven lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.",
      LOOK,
      "`df[[...]].head()` shows only the columns named, for the first 5 climbers. success is True or False, and its mean is the share that is True. `isna().sum()` counts the empty cells. `groupby(\"oxygen_used\")` splits the climbers into those with and without bottled oxygen, and `[\"success\"].mean()` is each group's share that reached the top.",
      blanks=blank(LOOK, ('df.groupby("oxygen_used")["success"].mean().round(3)', 'df.groupby("___")["success"].mean().round(3)')),
      think="You want the share of climbers who reached the top, for those with bottled oxygen and those without. Which column do you group by?", search="pandas groupby mean"),
    R("Look at the climbers", "look.py", "Read the last lines: the first real question you asked the data.", ex("look"), "oxygen.csv",
      guess=("Climbers with bottled oxygen against climbers without: how different is their share that reaches the top?", ["About the same", "With oxygen about twice as many", "With oxygen about three times as many"], 2, ex("look_guess", "")),
      recall=("Why do you look at the data before you train a model?", ["A model can't read CSV files", "To find what is missing and get a first feel for the answer", "It makes training faster"], 1, "Looking found the missing ages and the first big pattern: oxygen.")),
    W("Clean the climbers", "clean.py",
      "A model needs every input in every row. Climbers with no age are dropped. Words become numbers, and the many small peaks become one group, Other.",
      "Twelve lines in colour. The tab of clean.py shows no white dot.",
      CLEAN,
      "`dropna(subset=[...])` drops a row only when one of those columns is empty. `df[df[\"season\"] != \"Unknown\"]` keeps the rows with a known season. `where(..., \"Other\")` keeps the peak's name if it is one of the 4 most climbed, else puts Other.",
      blanks=blank(CLEAN, ('df = df.dropna(subset=["age", "sex", "peak_name"])', 'df = df.___(subset=["age", "sex", "peak_name"])')),
      think="Which pandas method drops the rows that have an empty cell?", search="pandas dropna subset"),
    R("Clean the climbers", "clean.py", "Every later script reads clean_climbers.csv.", ex("clean"), "clean_climbers.csv"),
]}

m2 = {"title": "A baseline to beat", "goal": "By the end of this part you will know the score of a guess with no model: say nobody makes it, and you are right 61.5% of the time.", "steps": [
    W("Turn the climbers into numbers, and split them", "baseline.py",
      "A model needs numbers. get_dummies turns each season and peak into its own 0-or-1 column. Then a quarter of the climbers are kept back to test on.",
      "Twelve lines in colour, with a word in place of the ___. The tab of baseline.py shows no white dot.",
      BASE,
      "`get_dummies` makes one column per season (season_Spring, season_Autumn…) and per peak, with 1 where it is that one. `astype(int)` turns True and False into 1 and 0. `train_test_split` keeps 25% back for the test. The baseline always says 0, not made it: `(test_y == 0).mean()` is how often that is right.",
      blanks=blank(BASE, ('x = pd.get_dummies(df[', 'x = pd.___(df[')),
      think="Which pandas function turns a column of words, like the season, into one 0-or-1 column per word?", search="pandas get_dummies"),
    R("Score the baseline", "baseline.py", "Every model after this must beat this number.", ex("baseline"), "baseline.json",
      guess=("Fewer than half the climbers reach the top. If you always say \"doesn't make it\", how often are you right?", ["About 39%", "About 62%", "About 90%"], 1, ex("baseline_guess", ""))),
]}

m3 = {"title": "A tree with one question", "goal": "By the end of this part you will have trained a decision tree that may ask only one question, read the question it chose, and seen it beat the baseline by far.", "steps": [
    W("Load the climbers in tree.py", "tree.py",
      "The same numbers and the same split as the baseline, so the test climbers are the same ones.",
      "Eleven lines in colour. The tab of tree.py shows no white dot.",
      TREE1,
      "The same lines as in baseline.py. `export_text` will print the tree's questions as text."),
    W("Train a tree that asks one question", "tree.py",
      "A decision tree asks yes-or-no questions about the inputs, like a game of 20 questions. max_depth=1 lets it ask only one. Which question will it pick?",
      "Eight more lines in colour, with words in place of the ___. The tab shows no white dot.",
      TREE2,
      "`DecisionTreeClassifier(max_depth=1)` may ask one question. `fit` tries every question on every column and keeps the one that splits the climbers best. `export_text` prints the questions it chose, and `get_depth()` how many it asks one after another. The rules are also saved in tree_rules.txt.",
      blanks=blank(TREE2, ("tree.fit(train_x, train_y)", "tree.___(train_x, train_y)"), ("train_right = accuracy_score(train_y, tree.predict(train_x)) * 100", "train_right = accuracy_score(train_y, tree.___(train_x)) * 100")),
      think="The two methods every scikit-learn model has: one learns, one guesses.", search="DecisionTreeClassifier"),
    R("Train the one-question tree", "tree.py", "Read the tree's question, then its score against the baseline's 61.5%.", ex("tree1"), "tree_rules.txt",
      guess=("The tree may ask one yes-or-no question about a climber. Which one do you think it picks?", ["Their age", "Did they use bottled oxygen?", "Which peak"], 1, ex("tree1_guess", "")),
      recall=("How does a decision tree pick its question?", ["At random", "It tries every question and keeps the one that splits the data best", "You give it the question"], 1, "fit tries every column and every cut, and keeps the question whose two groups are the most alike inside.")),
]}

m4 = {"title": "Deeper trees, and a tree that learns by heart", "goal": "By the end of this part you will have let the tree ask more questions, read its rules, and seen a tree with no limit learn the training climbers by heart: 87.0% on them, worse than a small tree on new ones.", "steps": [
    C("Let it ask three questions", "tree.py", "An experiment: three questions, one after another. Each answer leads to its own next question.",
      "The tree line now says max_depth=3. The tab shows no white dot.",
      "tree = DecisionTreeClassifier(max_depth=1, random_state=0)", "tree = DecisionTreeClassifier(max_depth=3, random_state=0)"),
    R("Read the three-question tree", "tree.py", "Follow one path from the top: what does it ask a climber without oxygen?", ex("tree3"), "tree_rules.txt",
      guess=("Three questions instead of one. How much better on the test climbers?", ["A lot: about 90%", "A little: under one point more", "Worse"], 1, ex("tree3_guess", ""))),
    C("Take the limit away", "tree.py", "max_depth=None lets the tree ask as many questions as it wants, until every group is pure or can't be split.",
      "The tree line now says max_depth=None. The tab shows no white dot.",
      "tree = DecisionTreeClassifier(max_depth=3, random_state=0)", "tree = DecisionTreeClassifier(max_depth=None, random_state=0)"),
    R("Train the tree with no limit", "tree.py", "The rules are now very long: look only at the last line, and compare the two numbers.", ex("treeN"), "tree_rules.txt",
      guess=("A tree with no limit on its questions. What happens?", ["Best on both", "Much better on the training climbers, worse on the test", "Worse on both"], 1, ex("treeN_guess", "")),
      recall=("A model is much better on its training data than on the test. What is that called?", ["Underfitting", "Overfitting: it learned the training data by heart", "A baseline"], 1, "With no limit, the tree made a rule for almost every training climber. Those rules don't hold for new climbers.")),
    C("Put a sensible limit back", "tree.py", "Between too simple and learned by heart: 10 questions deep.",
      "The tree line now says max_depth=10. The tab shows no white dot.",
      "tree = DecisionTreeClassifier(max_depth=None, random_state=0)", "tree = DecisionTreeClassifier(max_depth=10, random_state=0)"),
    R("Train the depth-10 tree", "tree.py", "Look at the last line: is this the best test score so far?", ex("tree10"), "tree_rules.txt"),
]}

m5 = {"title": "The column that cheats", "goal": "By the end of this part you will have seen a model score 88.4% by cheating: it used a number that is only known after the climb. You will know to ask of every input: would I have it before?", "steps": [
    W("Add the highest point each climber reached", "leak.py",
      "The data has one more column: highpoint_metres, the highest point each climber reached. It looks like a great input. Try it.",
      "Eighteen lines in colour, with a word in place of the ___. The tab of leak.py shows no white dot.",
      LEAK,
      "The same inputs as before, plus highpoint, the highest point reached in metres (0 where it is empty). A depth-3 tree, as in the last part. The score is saved in cheat.csv.",
      blanks=blank(LEAK, ('x["highpoint"] = df["highpoint_metres"].fillna(0)', 'x["highpoint"] = df["highpoint_metres"].___(0)')),
      think="Which pandas method puts a value, here 0, in every empty cell?"),
    R("Train with the extra column", "leak.py", "Compare with the depth-3 tree without it.", ex("leak"), "cheat.csv",
      guess=("With highpoint_metres added, how often will the depth-3 tree be right?", ["About the same, 77%", "Much more often, about 89%", "Less often"], 1, ex("leak_guess", "")),
      recall=("Why can't you use highpoint_metres to predict who reaches the top?", ["It has empty cells", "It is only known after the climb: at the start, you don't have it", "Trees can't use metres"], 1, "A model can only use what you would know when you ask it. A column from the future gives the answer away: that is called a leak.")),
]}

m6 = {"title": "A forest, and what really matters", "goal": "By the end of this part you will have trained 100 trees that vote, about as good as the best single tree without having to find its depth, and a picture of what decides who reaches the top.", "steps": [
    W("Train a forest of 100 trees", "forest.py",
      "One tree makes mistakes of its own. A forest trains 100 trees, each on a different random part of the climbers, and they vote. Many of their mistakes cancel out.",
      "Seventeen lines in colour, with words in place of the ___. The tab of forest.py shows no white dot.",
      FOREST,
      "`RandomForestClassifier(n_estimators=100)` is 100 trees. `min_samples_leaf=20` stops each tree from making a rule for fewer than 20 climbers, so no tree learns them by heart. `random_state=0` makes it the same every time.",
      blanks=blank(FOREST, ("forest = RandomForestClassifier(n_estimators=100, min_samples_leaf=20, random_state=0)", "forest = RandomForestClassifier(n_estimators=___, min_samples_leaf=20, random_state=0)"), ("forest.fit(train_x, train_y)", "forest.___(train_x, train_y)")),
      think="How many trees, as the step's title says? And which method trains?", search="RandomForestClassifier"),
    W("Find what matters most", "forest.py",
      "A forest also tells you how much each input helped its trees decide. That turns a model into an answer to a real question: what makes a climb succeed?",
      "Five more lines in colour. The tab shows no white dot.",
      IMPORT,
      "`feature_importances_` holds one number per column: how much it helped the trees' questions, all adding up to 1. `tail(10)` keeps the 10 biggest, and `barh` draws them as bars."),
    R("Train the forest", "forest.py", "Your best score so far, and the picture of what matters.", ex("forest"), "importance.png",
      look="The longest bar by far is oxygen_used, then year and hired. The peak and age matter much less.",
      guess=("Which input do you think helps the forest the most?", ["Age", "Bottled oxygen", "The season"], 1, ex("forest_guess", ""))),
    C("Let every tree learn by heart", "forest.py", "An experiment: min_samples_leaf=1 lets each tree make a rule for a single climber, like the tree with no limit that learned by heart.",
      "The forest line now says min_samples_leaf=1. The tab shows no white dot.",
      "forest = RandomForestClassifier(n_estimators=100, min_samples_leaf=20, random_state=0)", "forest = RandomForestClassifier(n_estimators=100, min_samples_leaf=1, random_state=0)"),
    R("Train the forest of deep trees", "forest.py", "Compare with the forest before, and with the single tree with no limit (74.9% on the test).", ex("forest1"), "importance.png",
      guess=("Each tree now learns its climbers by heart. What happens to the forest's test score?", ["It falls a lot, like the single tree", "It falls only a little: the votes cancel much of it out", "It goes up to 90%"], 1, ex("forest1_guess", ""))),
]}

m7 = {"title": "Plan your own climb", "goal": "By the end of this part you will have a model that gives your own chance of reaching the top for any plan you choose, and you will have seen how much each choice changes it.", "steps": [
    W("Write your plan", "my_climb.py",
      "The forest learns from every climber now, then gives the chance for one plan: yours. Put your own age in the plan when it works.",
      "Twenty-one lines in colour. The tab of my_climb.py shows no white dot.",
      MINE,
      "To judge a new plan, the forest learns from all the climbers: there is no test part here. `plan` is one climber as a dictionary: year, age, male (1 or 0), oxygen_used, hired (1 if the climber is a paid guide or porter), solo, season and peak. `reindex(columns=x.columns, fill_value=0)` gives it the same columns as the training data, with 0 for the seasons and peaks it isn't. `predict_proba(...)[0, 1]` is the chance of 1, reaching the top."),
    R("Get your chance", "my_climb.py", "A 25-year-old on Everest in spring, with oxygen.", ex("mine"), "my_chance.txt"),
    C("Go without oxygen", "my_climb.py", "An experiment: the same plan, with no bottled oxygen, as the best climbers do.",
      "The plan now has \"oxygen_used\": 0. The tab shows no white dot.",
      '"oxygen_used": 1,', '"oxygen_used": 0,'),
    R("Get your chance without oxygen", "my_climb.py", "Compare with the run before.", ex("mine_no_o2"), "my_chance.txt",
      guess=("Everest in spring, with no bottled oxygen. With oxygen it was 81%: what will your chance be now?", ["70%", "40%", "11%"], 2, ex("mine_no_o2_guess", ""))),
    C("Try Ama Dablam instead", "my_climb.py", "Everest is the highest. Ama Dablam is lower, 6,812 m, and loved by climbers. Same plan, no oxygen, another peak.",
      "The plan now says \"peak\": \"Ama Dablam\". The tab shows no white dot.",
      '"peak": "Everest",', '"peak": "Ama Dablam",'),
    R("Get your chance on Ama Dablam", "my_climb.py", "Now change the plan to your own: your age, your peak, your season.", ex("mine_ama"), "my_chance.txt"),
]}

m8 = {"title": "Do it again on new data: chess", "goal": "By the end of this part you will have used the ideas of this course on new data, with less help: 18,225 online chess games, a tree that predicts the winner from the two ratings, and the rule it found.", "steps": [
    W("Load and clean the games", "chess.py",
      "New data: games played on Lichess, with both players' ratings. A tree will predict if white wins. Games that ended in a draw are left out.",
      "Fifteen lines in colour, with words in place of the ___. The tab of chess.py shows no white dot.",
      CHESS1,
      "A rating says how strong a player is: the higher, the stronger. The same game is in the file twice now and then, so `drop_duplicates(\"game_id\")` keeps one. difference is white's rating minus black's.",
      blanks=blank(CHESS1, ('df = df.drop_duplicates("game_id")', 'df = df.___("game_id")'), ('df = df[df["winner"] != "draw"]', 'df = df[df["winner"] ___ "draw"]')),
      think="Which method drops rows in twice? And which sign keeps the rows that are NOT a draw?"),
    R("Load the games", "chess.py", "How often does white win? Is it a coin toss?", ex("chess_load"), "clean_games.csv"),
    W("Split, get a baseline, and grow a tree", "chess.py",
      "The same three ideas as for the climbers: keep a test part, find the score to beat, and train a small tree you can read.",
      "Eleven more lines in colour, with words in place of the ___. The tab shows no white dot.",
      CHESS2,
      "The baseline always says whichever answer is more common. A depth-2 tree asks two questions about the ratings.",
      blanks=blank(CHESS2, ("tree = DecisionTreeClassifier(max_depth=2, random_state=0)", "tree = DecisionTreeClassifier(max_depth=___, random_state=0)"), ("tree.fit(train_x, train_y)", "tree.___(train_x, train_y)"), ("print(export_text(tree, feature_names=list(x.columns)))", "print(___(tree, feature_names=list(x.columns)))")),
      think="How deep is a tree with two questions? Which method trains it? And which function prints its rules as text?"),
    R("Read the chess tree", "chess.py", "Look at the scores, then read the first question of the tree.", ex("chess"), "chess.json",
      guess=("Which question do you think the tree asks first?", ["How high is white's rating?", "Is the rating difference above about 0?", "How high is black's rating?"], 1, ex("chess_guess", ""))),
    C("Let the chess tree ask more", "chess.py", "Your own experiment, as on the climbers: a deeper tree.",
      "The tree line now says max_depth=6. The tab shows no white dot.",
      "tree = DecisionTreeClassifier(max_depth=2, random_state=0)", "tree = DecisionTreeClassifier(max_depth=6, random_state=0)"),
    R("Run the deeper chess tree", "chess.py", "Does the extra depth help? Read the score.", ex("chess6"), "chess.json",
      recall=("What did you do again on the chess games, with less help?", ["Only the forest", "Clean, split, baseline, grow a tree and read its rules", "Nothing new"], 1, "The ideas of the course on new data, on your own. That is how you know you have them.")),
]}

course = {
    "idea": {
        "title": "Everest or Bust",
        "pitch": "Predict who reaches the top of the Himalaya's highest peaks, from 73,007 real climbers: trees you can read, a column that cheats, a forest, and your own chance on Everest.",
        "whyItFits": "Real stakes and a real record: every Himalayan climber since 1905. Decision trees show their reasoning as plain questions, so you see what the model learned, and one tempting column teaches the most common mistake in ML.",
        "skillsTaught": ["Cleaning real data", "Words into 0-or-1 columns", "Decision trees you can read", "Overfitting and depth", "Leaks: columns from the future", "Random forests and what matters", "Using a model on your own plan"],
        "estimatedHours": 4,
        "finishedLooksLike": "Python scripts that clean 73,007 real climbers and train trees and a forest on them, from a 61.5% baseline to 78.5%, a tree's rules you can read, a leak caught, a chart of what decides a climb, your own chance on Everest, and a chess tree.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Everest or Bust"},
            {"kind": "text", "label": "73,007 climbers, 1905 to 2019"},
            {"kind": "table", "label": "The tree's rules"},
            {"kind": "chart", "label": "What decides who reaches the top"},
            {"kind": "text", "label": "Your chance on Everest"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6, m7, m8],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
