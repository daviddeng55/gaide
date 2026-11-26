# Builds src/core/courses/hero-villain.json. Run: python3 hero-villain.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

URL = "https://raw.githubusercontent.com/fivethirtyeight/data/master/comic-characters/marvel-wikia-data.csv"
DC = "https://raw.githubusercontent.com/fivethirtyeight/data/master/comic-characters/dc-wikia-data.csv"

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_marvel.csv")
print(df.shape)
print(df[["name", "ALIGN", "EYE", "HAIR", "APPEARANCES"]].head())
print(df["ALIGN"].value_counts())
df = df[df["ALIGN"].isin(["Good Characters", "Bad Characters"])].copy()
df["villain"] = df["ALIGN"] == "Bad Characters"
print(f"Kept {len(df)} heroes and villains, {df['villain'].mean() * 100:.1f}% villains")
df.to_csv("characters.csv", index=False)
'''
CLUES = '''
import pandas as pd

df = pd.read_csv("characters.csv")
clue = df.groupby("EYE")["villain"].agg(["mean", "count"])
print(clue[clue["count"] >= 100].sort_values("mean").round(2))
clue.to_csv("clue.csv")
'''
BASE = '''
import json
import pandas as pd
from sklearn.model_selection import train_test_split

df = pd.read_csv("characters.csv")
train, test = train_test_split(df, test_size=0.25, random_state=0, stratify=df["villain"])
right = test["villain"].mean() * 100
print(f"Always say villain: {right:.1f}% right on {len(test)} characters")
json.dump({"always_villain": round(right, 1)}, open("baseline.json", "w"))
'''
FOREST = '''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score

df = pd.read_csv("characters.csv")
looks = ["SEX", "EYE", "HAIR", "ID", "ALIVE"]
inputs = pd.get_dummies(df[looks].fillna("Unknown"))
inputs["Year"] = df["Year"].fillna(df["Year"].median())
inputs["APPEARANCES"] = df["APPEARANCES"].fillna(1)
train_x, test_x, train_y, test_y = train_test_split(inputs, df["villain"], test_size=0.25, random_state=0, stratify=df["villain"])
forest = RandomForestClassifier(n_estimators=200, random_state=0)
forest.fit(train_x, train_y)
print(f"On characters it trained on: {accuracy_score(train_y, forest.predict(train_x)) * 100:.1f}% right")
right = accuracy_score(test_y, forest.predict(test_x)) * 100
print(f"On new characters: {right:.1f}% right")
json.dump({"forest_accuracy": round(right, 1)}, open("forest.json", "w"))
'''
IMPORT = '''
importance = pd.Series(forest.feature_importances_, index=inputs.columns).sort_values()
print(importance.tail(6).round(3))
'''
MINE = '''
mine = pd.DataFrame({"SEX": ["Male Characters"], "EYE": ["Red Eyes"], "HAIR": ["No Hair"], "ID": ["Secret Identity"], "ALIVE": ["Living Characters"]})
mine_x = pd.get_dummies(mine).reindex(columns=inputs.columns, fill_value=0)
mine_x["Year"] = 1975
mine_x["APPEARANCES"] = 20
print(f"Chance your character is a villain: {forest.predict_proba(mine_x)[0][1] * 100:.0f}%")
'''
DC1 = f'''
import pandas as pd

df = pd.read_csv("{DC}")
df = df[df["ALIGN"].isin(["Good Characters", "Bad Characters"])].copy()
df["villain"] = df["ALIGN"] == "Bad Characters"
print(f"{{len(df)}} DC heroes and villains, {{df['villain'].mean() * 100:.1f}}% villains")
df.to_csv("dc.csv", index=False)
'''
DC2 = '''
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score

looks = ["SEX", "EYE", "HAIR", "ID", "ALIVE"]
inputs = pd.get_dummies(df[looks].fillna("Unknown"))
inputs["APPEARANCES"] = df["APPEARANCES"].fillna(1)
train_x, test_x, train_y, test_y = train_test_split(inputs, df["villain"], test_size=0.25, random_state=0, stratify=df["villain"])
forest = RandomForestClassifier(n_estimators=200, max_depth=8, random_state=0)
forest.fit(train_x, train_y)
print(f"DC, new characters: {accuracy_score(test_y, forest.predict(test_x)) * 100:.1f}% right")
'''

m1 = {"title": "Get 16,000 Marvel characters", "goal": "By the end of this part you will have characters.csv: every Marvel hero and villain on the fan wiki, with their eyes, hair, identity and how often they appear.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the Marvel characters...")
df = pd.read_csv(url)
df.to_csv("raw_marvel.csv", index=False)
print(f"Saved {{len(df)}} characters to raw_marvel.csv")
''',
      "Every character on the Marvel fan wiki, collected by FiveThirtyEight. ALIGN says good, bad or neutral. ID is a secret or public identity. APPEARANCES is how many comics they are in; Year is their first."),
    R("Download the characters", "fetch_data.py", "Now the data is in your folder as raw_marvel.csv.", ex("fetch"), "raw_marvel.csv"),
    W("Look at the characters", "look.py", "Before a model, you look. Then keep the heroes and villains (the neutral and unknown ones go), and make the answer: villain, True or False.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`isin([…])` keeps the rows whose ALIGN is one of the two. `df[\"ALIGN\"] == \"Bad Characters\"` is True for each villain: the answer the model learns.",
      blanks=blank(LOOK, ('df = df[df["ALIGN"].isin(["Good Characters", "Bad Characters"])].copy()', 'df = df[df["ALIGN"].___(["Good Characters", "Bad Characters"])].copy()')),
      think="Which method checks if each value is in a list?"),
    R("Look at the characters", "look.py", "Who is first? And are there more heroes or villains?", ex("look"), "characters.csv",
      guess=("In Marvel comics, which side do you think is bigger?", ["The heroes", "The villains", "About the same"], 1, ex("look_guess", ""))),
]}

m2 = {"title": "Clues: eyes, hair and secrets", "goal": "By the end of this part you will know which looks give a villain away, from the share of villains in each group.", "steps": [
    W("Read the eyes", "clues.py", "For each eye colour, the share of villains. The mean of True and False is the share of True.",
      "Some lines in colour, with a word in place of the ___. The tab of clues.py shows no white dot.", CLUES,
      "`groupby(\"EYE\")[\"villain\"].agg([\"mean\", \"count\"])` gives each eye colour's share of villains and how many characters have it. Only colours with 100 or more are shown.",
      blanks=blank(CLUES, ('clue = df.groupby("EYE")["villain"].agg(["mean", "count"])', 'clue = df.___("EYE")["villain"].agg(["mean", "count"])')),
      think="Which pandas method puts the rows in groups by a column's value?"),
    R("Read the eyes", "clues.py", "Which eyes are the most villainous?", ex("eyes"), "clue.csv",
      guess=("Which eye colour do you think is the most likely to be a villain's?", ["Blue", "Red", "Green"], 1, ex("eyes_guess", ""))),
    C("Read the hair", "clues.py", "The same question for hair.",
      "The groupby line now groups by HAIR. The tab shows no white dot.",
      'clue = df.groupby("EYE")["villain"].agg(["mean", "count"])', 'clue = df.groupby("HAIR")["villain"].agg(["mean", "count"])'),
    R("Read the hair", "clues.py", "Which hair is the most villainous?", ex("hair"), "clue.csv"),
    C("Read the identity", "clues.py", "A secret identity, a public one, or none at all?",
      "The groupby line now groups by ID. The tab shows no white dot.",
      'clue = df.groupby("HAIR")["villain"].agg(["mean", "count"])', 'clue = df.groupby("ID")["villain"].agg(["mean", "count"])'),
    R("Read the identity", "clues.py", "Do villains keep their names secret?", ex("id"), "clue.csv",
      guess=("Who do you think is more often a villain?", ["A character with a secret identity", "A character with a public identity"], 0, ex("id_guess", ""))),
    C("Read men and women", "clues.py", "One more clue: are the men or the women more often villains?",
      "The groupby line now groups by SEX. The tab shows no white dot.",
      'clue = df.groupby("ID")["villain"].agg(["mean", "count"])', 'clue = df.groupby("SEX")["villain"].agg(["mean", "count"])'),
    R("Read men and women", "clues.py", "Compare the two shares, and how many of each.", ex("sex"), "clue.csv"),
]}

m3 = {"title": "The guess to beat", "goal": "By the end of this part you will have the baseline on a test part kept back: always saying villain.", "steps": [
    W("Always say villain", "baseline.py", "Keep a quarter of the characters back for the test, with the same share of villains (stratify). The simplest guess: villain, every time.",
      "Some lines in colour. The tab of baseline.py shows no white dot.", BASE,
      "`stratify=df[\"villain\"]` keeps the share of villains the same in both parts. The mean of the test's True and False is how often 'villain' is right."),
    R("Score the baseline", "baseline.py", "Any model must beat this.", ex("base"), "baseline.json"),
]}

m4 = {"title": "A forest that learns by heart", "goal": "By the end of this part you will have trained a forest, caught it learning the training characters by heart, and tamed it.", "steps": [
    W("Train a forest", "forest.py", "A forest of 200 trees, from the looks, the first year and the appearances. Score it on the characters it trained on, and on new ones.",
      "Some lines in colour, with words in place of the ___. The tab of forest.py shows no white dot.", FOREST,
      "`pd.get_dummies` turns each look into columns of 0 and 1 (EYE_Red Eyes, EYE_Blue Eyes…), as a model needs numbers. A missing year gets the middle year; missing appearances count as 1.",
      blanks=blank(FOREST, ('inputs = pd.get_dummies(df[looks].fillna("Unknown"))', 'inputs = pd.___(df[looks].fillna("Unknown"))'), ('forest.fit(train_x, train_y)', 'forest.___(train_x, train_y)')),
      think="Which pandas function turns words into columns of 0 and 1? And which method trains the forest?", search="pandas get_dummies"),
    R("Score the forest", "forest.py", "Compare the two lines, and the baseline.", ex("forest"), "forest.json",
      guess=("On the characters it trained on, the forest will be right very often. On new characters?", ["Just as often", "Much less often, about 70%"], 1, ex("forest_guess", "")),
      recall=("What does a big gap between the training score and the test score mean?", ["The test is broken", "The model learned the training rows by heart, not rules that hold for new ones", "More trees are needed"], 1, "Overfitting: deep trees can remember each training character. The test score is the one that counts.")),
    C("Keep the trees short", "forest.py", "An experiment: no tree deeper than 8 questions. Short trees can't remember each character.",
      "The forest line now says max_depth=8. The tab shows no white dot.",
      "forest = RandomForestClassifier(n_estimators=200, random_state=0)", "forest = RandomForestClassifier(n_estimators=200, max_depth=8, random_state=0)"),
    R("Score the short trees", "forest.py", "Look at the gap between the two lines now.", ex("short"), "forest.json"),
]}

m5 = {"title": "What gives a villain away", "goal": "By the end of this part you will know what the forest leans on, and how much it loses without it.", "steps": [
    W("Rank the clues", "forest.py", "A forest says how much it used each input. Read the top 6.",
      "Some more lines in colour. The tab shows no white dot.", IMPORT,
      "`feature_importances_` holds one number per column, adding up to 1. The bigger, the more the trees used it."),
    R("Rank the clues", "forest.py", "Is it the eyes? The hair?", ex("importance"), "forest.json",
      guess=("Which input do you think helps the forest most?", ["Red eyes", "How many comics they appear in", "Blond hair"], 1, ex("importance_guess", ""))),
    C("Hide the appearances", "forest.py", "An experiment: give every character 0 appearances, so the forest can't use them.",
      "The APPEARANCES line now sets 0 for everyone. The tab shows no white dot.",
      'inputs["APPEARANCES"] = df["APPEARANCES"].fillna(1)', 'inputs["APPEARANCES"] = 0'),
    R("Score without appearances", "forest.py", "How much does the score fall?", ex("noappear"), "forest.json"),
    C("Bring the appearances back", "forest.py", "Back to the real appearances.",
      "The APPEARANCES line reads them from the data again. The tab shows no white dot.",
      'inputs["APPEARANCES"] = 0', 'inputs["APPEARANCES"] = df["APPEARANCES"].fillna(1)'),
    R("Score with appearances", "forest.py", "The forest you keep.", ex("back"), "forest.json"),
]}

m6 = {"title": "Hero or villain: your own character", "goal": "By the end of this part you will have described characters you make up, and asked the forest how likely each is to be a villain.", "steps": [
    W("Describe a character", "forest.py", "Make up a character: their looks, their first year and how often they appear. Ask for the chance they are a villain.",
      "Some more lines in colour. The tab shows no white dot.", MINE,
      "mine has the same five looks. `get_dummies` then `reindex(columns=inputs.columns, fill_value=0)` gives it exactly the forest's columns, 0 where it has none. `predict_proba(…)[0][1]` is the chance of True: villain."),
    R("Ask about your character", "forest.py", "Red eyes, no hair, a secret: villain?", ex("mine"), "forest.json"),
    C("Make a hero", "forest.py", "Your own experiment: blue eyes, blond hair, a woman with a public identity.",
      "The mine line now describes a blond, blue-eyed woman with a public identity. The tab shows no white dot.",
      'mine = pd.DataFrame({"SEX": ["Male Characters"], "EYE": ["Red Eyes"], "HAIR": ["No Hair"], "ID": ["Secret Identity"], "ALIVE": ["Living Characters"]})',
      'mine = pd.DataFrame({"SEX": ["Female Characters"], "EYE": ["Blue Eyes"], "HAIR": ["Blond Hair"], "ID": ["Public Identity"], "ALIVE": ["Living Characters"]})'),
    R("Ask about your hero", "forest.py", "Lower than the red-eyed one?", ex("mine2"), "forest.json",
      guess=("How likely will the forest think she is a villain?", ["Under 30%", "About 50%", "Over 80%"], 0, ex("mine2_guess", ""))),
    C("Make them a star", "forest.py", "One more: the same character in 500 comics, like a main hero.",
      "The appearances line for your character now says 500. The tab shows no white dot.",
      'mine_x["APPEARANCES"] = 20', 'mine_x["APPEARANCES"] = 500'),
    R("Ask about the star", "forest.py", "Does fame change the answer?", ex("mine3"), "forest.json"),
]}

m7 = {"title": "Do it again on new data: DC", "goal": "By the end of this part you will have done it again on DC's heroes and villains, with less help.", "steps": [
    W("Load the DC characters", "dc.py", "The same data for DC: Batman, Superman and their villains, from the same fan-wiki study.",
      "Some lines in colour, with a word in place of the ___. The tab of dc.py shows no white dot.", DC1,
      "The same columns as Marvel's, except the year: YEAR in capitals. The same two lines make the answer.",
      blanks=blank(DC1, ('df["villain"] = df["ALIGN"] == "Bad Characters"', 'df["villain"] = df["ALIGN"] == "___"')),
      think="Which ALIGN value means a villain?"),
    R("Load DC", "dc.py", "Are villains the bigger side in DC too?", ex("dc"), "dc.csv",
      guess=("At Marvel, 59.2% are villains. At DC?", ["More villains, about 70%", "About half and half", "Mostly heroes"], 1, ex("dc_guess", ""))),
    W("Train a forest on DC", "dc.py", "Your own forest on DC: the looks and the appearances, short trees.",
      "Some more lines in colour. The tab shows no white dot.", DC2,
      "The same steps as forest.py, without the year. The baseline here is about 50%: always saying villain is right half the time."),
    R("Score the DC forest", "dc.py", "Compare with half and half.", ex("dc_forest"), "dc.csv",
      recall=("What did you do again on DC, with less help?", ["Trained a network", "Kept two sides, made a yes-or-no answer, checked the baseline, and trained short trees", "Nothing new"], 1, "The same steps on new data: the baseline changed, so the score means something else.")),
    C("Shorter trees on DC", "dc.py", "Your own experiment: trees of 4 questions at most.",
      "The forest line now says max_depth=4. The tab shows no white dot.",
      "forest = RandomForestClassifier(n_estimators=200, max_depth=8, random_state=0)", "forest = RandomForestClassifier(n_estimators=200, max_depth=4, random_state=0)"),
    R("Score the shorter trees", "dc.py", "Better or worse than 8?", ex("dc4"), "dc.csv"),
]}

course = {
    "idea": {
        "title": "Hero or Villain?",
        "pitch": "Teach a forest to tell Marvel's heroes from its villains by their eyes, hair and secrets, catch it learning by heart, and ask it about characters you make up.",
        "whyItFits": "16,000 real characters make clues you can see: red eyes, no hair, a secret identity. A forest that scores 96% on what it trained on and 70% on new characters shows overfitting better than any chart.",
        "skillsTaught": ["Turning words into columns", "Shares by group", "Random forests", "Overfitting and tree depth", "Feature importance", "Chances, not only answers"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that find the looks of a villain in 11,000 Marvel characters, train a forest and tame it, find what it leans on, rate characters you make up, and do it again on DC.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Hero or Villain?"},
            {"kind": "table", "label": "Villains by eye colour"},
            {"kind": "table", "label": "Training score against test score"},
            {"kind": "table", "label": "Your character's chance"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6, m7],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
