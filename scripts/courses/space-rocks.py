# Builds src/core/courses/space-rocks.json. Run: python3 build.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

URL = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2019/2019-06-11/meteorites.csv"
PLANETS = "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/planets.csv"

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_meteorites.csv")
print(df.shape)
print(df[["name", "class", "mass", "fall", "year", "lat", "long"]].head())
print(df[["mass", "year", "lat", "long"]].isna().sum())
print(df["fall"].value_counts())
print(df.sort_values("mass", ascending=False)[["name", "mass", "year"]].head(5))
df["fall"].value_counts().to_csv("fall_counts.csv")
'''
MISTAKES = '''
import pandas as pd

df = pd.read_csv("raw_meteorites.csv")
future = df[df["year"] > 2016]
print(f"From the future: {len(future)}")
print(future[["name", "year", "fall"]])
at_zero = ((df["lat"] == 0) & (df["long"] == 0)).sum()
print(f"At latitude 0, longitude 0, a spot in the sea: {at_zero}")
print(f"Weighing 0 grams: {(df['mass'] == 0).sum()}")
pd.Series({"future": len(future), "at_zero": at_zero}).to_csv("mistakes.csv")
'''
CLEAN = '''
import numpy as np
import pandas as pd

df = pd.read_csv("raw_meteorites.csv")
df = df.dropna(subset=["mass", "year", "lat", "long"])
df = df[(df["year"] <= 2016) & ~((df["lat"] == 0) & (df["long"] == 0)) & (df["mass"] > 0)]
df["log_mass"] = np.log10(df["mass"])
print(f"{len(df)} meteorites left")
print(df[["mass", "log_mass"]].describe().round(1))
df.to_csv("clean_meteorites.csv", index=False)
'''
MAP = '''
import pandas as pd
import matplotlib.pyplot as plt

df = pd.read_csv("clean_meteorites.csv")
plt.figure(figsize=(10, 5))
plt.scatter(df["long"], df["lat"], s=1, alpha=0.3)
plt.xlabel("longitude")
plt.ylabel("latitude")
plt.savefig("map.png")
print(f"Drew {len(df)} meteorites")
'''
SIZES = '''
import pandas as pd
import matplotlib.pyplot as plt

df = pd.read_csv("clean_meteorites.csv")
fig, (left, right) = plt.subplots(1, 2, figsize=(10, 4))
left.hist(df["mass"], bins=50)
left.set_title("mass in grams")
right.hist(df["log_mass"], bins=50)
right.set_title("log10 of the mass")
plt.savefig("sizes.png")
print(f"Middle mass: {df['mass'].median():.0f} grams. Heaviest: {df['mass'].max():.0f} grams")
'''
IRON = '''
iron = df["class"].str.startswith("Iron")
print(f"Iron meteorites: {iron.sum()}, middle mass {df.loc[iron, 'mass'].median():.0f} grams")
print(f"Stony meteorites: {(~iron).sum()}, middle mass {df.loc[~iron, 'mass'].median():.0f} grams")
'''
ODD = '''
import pandas as pd
from sklearn.ensemble import IsolationForest

df = pd.read_csv("clean_meteorites.csv")
inputs = ["log_mass", "year", "lat", "long"]
forest = IsolationForest(n_estimators=200, contamination=0.001, random_state=0)
forest.fit(df[inputs])
df["oddness"] = forest.decision_function(df[inputs])
df["odd"] = forest.predict(df[inputs]) == -1
print(f"Flagged as odd: {df['odd'].sum()} of {len(df)}")
strangest = df.sort_values("oddness")[["name", "mass", "year", "lat", "long", "fall"]].head(8)
print(strangest)
strangest.to_csv("strangest.csv", index=False)
'''
FELL1 = '''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, recall_score

df = pd.read_csv("clean_meteorites.csv")
df["fell"] = (df["fall"] == "Fell").astype(int)
inputs = ["log_mass", "year", "lat", "long"]
train_x, test_x, train_y, test_y = train_test_split(df[inputs], df["fell"], test_size=0.25, random_state=42, stratify=df["fell"])
print(f"Always say Found: {(test_y == 0).mean() * 100:.1f}% right, and it catches 0 of the {test_y.sum()} that fell")
'''
FELL2 = '''
forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=5, random_state=0)
forest.fit(train_x, train_y)
guesses = forest.predict(test_x)
print(f"Forest: {accuracy_score(test_y, guesses) * 100:.1f}% right")
print(f"Falls it catches: {recall_score(test_y, guesses) * 100:.1f}% of them")
json.dump({"fell_accuracy": round(accuracy_score(test_y, guesses) * 100, 1)}, open("fell.json", "w"))
'''
PLAN1 = f'''
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

df = pd.read_csv("{PLANETS}")
df = df.dropna(subset=["orbital_period", "distance"])
df["log_orbit"] = np.log10(df["orbital_period"])
df["log_distance"] = np.log10(df["distance"])
print(f"{{len(df)}} planets, found from {{df['year'].min()}} to {{df['year'].max()}}")
df.to_csv("clean_planets.csv", index=False)
'''
PLAN2 = '''
inputs = ["log_orbit", "log_distance", "year"]
forest = IsolationForest(n_estimators=200, contamination=0.01, random_state=0)
forest.fit(df[inputs])
df["oddness"] = forest.decision_function(df[inputs])
strangest = df.sort_values("oddness")[["method", "orbital_period", "distance", "year"]].head(6)
print(strangest)
strangest.to_csv("odd_planets.csv", index=False)
'''

m1 = {"title": "Get the meteorites", "goal": "By the end of this part you will know what is in NASA's list of 45,716 meteorites, and what is wrong with it.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the meteorites...")
df = pd.read_csv(url)
df.to_csv("raw_meteorites.csv", index=False)
print(f"Saved {{len(df)}} meteorites to raw_meteorites.csv")
''',
      "Every known meteorite on Earth, from the Meteoritical Society's list kept by NASA, shared by the TidyTuesday project: its name, its kind (class), its mass in grams, whether someone saw it fall (Fell) or found it later (Found), the year, and where."),
    R("Download the meteorites", "fetch_data.py", "Now the data is in your folder as raw_meteorites.csv.", ex("fetch"), "raw_meteorites.csv"),
    W("Look at the meteorites", "look.py", "Before a model, you look: what is missing, how many were seen falling, and the heaviest.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`isna().sum()` counts the gaps. `value_counts()` counts Fell and Found. `sort_values(\"mass\", ascending=False)` puts the heaviest first.",
      blanks=blank(LOOK, ('print(df.sort_values("mass", ascending=False)[["name", "mass", "year"]].head(5))', 'print(df.___("mass", ascending=False)[["name", "mass", "year"]].head(5))')),
      think="Which pandas method puts the rows in order of a column?"),
    R("Look at the meteorites", "look.py", "Read the heaviest five, and the Fell count.", ex("look"), "fall_counts.csv",
      guess=("The heaviest meteorite ever found. How heavy do you think it is?", ["About 60 kg", "About 6 tonnes", "About 60 tonnes"], 2, ex("look_guess", ""))),
    W("Find the mistakes", "mistakes.py", "Real data has mistakes. Some you can find with plain rules: a year in the future, a place in the middle of the sea, a weight of 0.",
      "Some lines in colour, with a number in place of the ___. The tab of mistakes.py shows no white dot.", MISTAKES,
      "The data was collected up to 2016, so a later year can't be true. Latitude 0, longitude 0 is a spot in the Atlantic: here it stands for 'place unknown'.",
      blanks=blank(MISTAKES, ('future = df[df["year"] > 2016]', 'future = df[df["year"] > ___]')),
      think="The list was collected up to 2016. Which year must a real meteorite not be after?"),
    R("Find the mistakes", "mistakes.py", "Read each line.", ex("mistakes"), "mistakes.csv",
      guess=("How many meteorites do you think sit at latitude 0, longitude 0, in the sea?", ["None", "About 60", "About 6,000"], 2, ex("mistakes_guess", ""))),
    W("Clean the meteorites", "clean.py", "Drop the gaps and the mistakes. Mass goes from a fraction of a gram to 60 tonnes, so you also make log_mass: about how many zeros it has.",
      "Some lines in colour, with a word in place of the ___. The tab of clean.py shows no white dot.", CLEAN,
      "`~` means not: the rows NOT at 0, 0. `np.log10` of a mass counts its zeros, about: 10 grams is 1, 1,000 grams is 3, 1,000,000 grams is 6.",
      blanks=blank(CLEAN, ('df["log_mass"] = np.log10(df["mass"])', 'df["log_mass"] = np.___(df["mass"])')),
      think="Which numpy function gives the logarithm in base 10?"),
    R("Clean the meteorites", "clean.py", "Compare mass and log_mass in the table.", ex("clean"), "clean_meteorites.csv"),
]}

m2 = {"title": "A map from two columns", "goal": "By the end of this part you will have drawn a world map from latitude and longitude alone, and seen how where people are shapes the data.", "steps": [
    W("Draw every meteorite where it was found", "map.py", "Latitude and longitude are numbers. Draw them as x and y, and a map appears.",
      "Some lines in colour. The tab of map.py shows no white dot.", MAP,
      "Longitude goes left to right, latitude bottom to top. `figsize=(10, 5)` makes the picture wide, like a map."),
    R("Draw the map", "map.py", "What shapes do you see?", ex("map"), "map.png",
      look="The continents appear, drawn by dots. There are thick clouds in Antarctica (bottom), in the Sahara and in Oman: in ice and desert, a dark rock is easy to spot.",
      guess=("Where on Earth do you think the most meteorites are found?", ["Where most people live", "In Antarctica and deserts"], 1, ex("map_guess", ""))),
    C("Draw only the ones seen falling", "map.py", "An experiment: keep only the meteorites someone saw fall.",
      "The read_csv line now keeps fall == \"Fell\". The tab shows no white dot.",
      'df = pd.read_csv("clean_meteorites.csv")', 'df = pd.read_csv("clean_meteorites.csv").query("fall == \'Fell\'")'),
    R("Draw the falls", "map.py", "Compare with the map of all meteorites.", ex("map_fell"), "map.png",
      look="Now the dots follow where people live: Europe, India, Japan, the eastern United States. Antarctica is almost empty.",
      recall=("Why are the meteorites seen falling where people live?", ["Meteorites fall more there", "Someone must be there to see it: the data shows where people look, not only where rocks fall", "It is a mistake"], 1, "Data shows how it was collected. Meteorites fall everywhere, but they are seen falling where people are.")),
]}

m3 = {"title": "Grams to tonnes: a log scale", "goal": "By the end of this part you will have seen why a mass from 0.01 grams to 60 tonnes needs a log scale.", "steps": [
    W("Draw the masses, plain and as a log", "sizes.py", "Two pictures side by side: how many meteorites of each mass, in grams, and as log10.",
      "Some lines in colour. The tab of sizes.py shows no white dot.", SIZES,
      "`plt.subplots(1, 2)` makes two pictures side by side. `hist` counts how many fall in each of 50 bins."),
    R("Draw the masses", "sizes.py", "Compare the two pictures.", ex("sizes"), "sizes.png",
      look="Left: one tall bar at 0 and nothing else, as a few giants stretch the scale. Right: a hill around 1 to 2, a few grams to a hundred, with a long tail of big ones.",
      guess=("On the plain picture, what will you see?", ["A nice hill", "One bar at the left and almost nothing else"], 1, ex("sizes_guess", "")),
      recall=("Why use log_mass and not mass?", ["It is shorter", "Mass goes from a fraction of a gram to 60 tonnes: a log puts small and big on one readable scale", "Models need small numbers"], 1, "With a log, each step is ten times more. A model, and your eyes, can then see the small and the big.")),
    W("Compare iron and stone", "sizes.py", "Most meteorites are stone. A few are almost pure iron and nickel, from the core of a broken planet. Which are heavier?",
      "Some more lines in colour. The tab shows no white dot.", IRON,
      "`str.startswith(\"Iron\")` is True for every class whose name starts with Iron (Iron, IIIAB…). `df.loc[iron, \"mass\"]` is the mass of the iron ones only."),
    R("Compare iron and stone", "sizes.py", "Read the two lines.", ex("iron"), "sizes.png",
      guess=("Iron or stone: which do you think has the bigger middle mass?", ["Stone", "Iron, by far"], 1, ex("iron_guess", ""))),
]}

m4 = {"title": "Find the strangest rocks", "goal": "By the end of this part you will have used an isolation forest, a model that finds what is unlike the rest with no labels, and met the strangest meteorites on Earth.", "steps": [
    W("Train an isolation forest", "odd.py", "An isolation forest cuts the data at random again and again. A meteorite that is easy to cut off alone is unlike the others: odd.",
      "Some lines in colour, with words in place of the ___. The tab of odd.py shows no white dot.", ODD,
      "`contamination=0.001` says about 1 in 1,000 is odd. `decision_function` gives each meteorite an oddness score: the lower, the odder. `predict` gives -1 for odd and 1 for normal.",
      blanks=blank(ODD, ('forest = IsolationForest(n_estimators=200, contamination=0.001, random_state=0)', 'forest = ___(n_estimators=200, contamination=0.001, random_state=0)'), ('forest.fit(df[inputs])', 'forest.___(df[inputs])')),
      think="Which scikit-learn model isolates odd points? And which method trains it?", search="IsolationForest"),
    R("Find the strangest", "odd.py", "Read the 8 strangest: why is each odd?", ex("odd"), "strangest.csv",
      guess=("What kind of meteorite do you think the forest finds strangest?", ["Small, recent ones", "Old, giant iron ones, found centuries ago", "Ones in Antarctica"], 1, ex("odd_guess", "")),
      recall=("How is an isolation forest different from a classifier?", ["It is faster", "It has no labels: it finds what is unlike the rest", "It only works on rocks"], 1, "Like k-means, it learns from the data's shape alone. Odd points are the ones easy to cut off.")),
    C("Ignore the year", "odd.py", "An experiment: without the year, only size and place can make a meteorite odd.",
      "The inputs line now has 3 names. The tab shows no white dot.",
      'inputs = ["log_mass", "year", "lat", "long"]', 'inputs = ["log_mass", "lat", "long"]'),
    R("Find the strangest without the year", "odd.py", "Which rocks are odd now?", ex("odd3"), "strangest.csv"),
    C("Call 1 in 100 odd", "odd.py", "contamination is your guess of how many are odd. An experiment: 1 in 100 instead of 1 in 1,000.",
      "The forest line now says contamination=0.01. The tab shows no white dot.",
      "forest = IsolationForest(n_estimators=200, contamination=0.001, random_state=0)", "forest = IsolationForest(n_estimators=200, contamination=0.01, random_state=0)"),
    R("Flag 1 in 100", "odd.py", "How many are flagged now? Are the strangest the same?", ex("odd100"), "strangest.csv"),
]}

m5 = {"title": "Seen falling, or found later?", "goal": "By the end of this part you will have trained a classifier for something rare, 3 meteorites in 100, and seen why accuracy alone lies about it.", "steps": [
    W("A baseline for a rare class", "fell.py", "Only about 3 meteorites in 100 were seen falling. Saying 'found' every time is almost always right, and useless.",
      "Some lines in colour, with a word in place of the ___. The tab of fell.py shows no white dot.", FELL1,
      "fell is 1 when someone saw it fall. `stratify` keeps the same few falls in both parts. The baseline says 0, found, for every meteorite.",
      blanks=blank(FELL1, ('df["fell"] = (df["fall"] == "Fell").astype(int)', 'df["fell"] = (df["fall"] == "___").astype(int)')),
      think="Which word in the fall column means someone saw it fall?"),
    W("Train a forest and count the falls it catches", "fell.py", "Accuracy counts every right answer. Recall counts only the falls: of the meteorites that fell, how many did it catch?",
      "Some more lines in colour, with a word in place of the ___. The tab shows no white dot.", FELL2,
      "`recall_score` is the share of real falls that the forest called falls.",
      blanks=blank(FELL2, ('print(f"Falls it catches: {recall_score(test_y, guesses) * 100:.1f}% of them")', 'print(f"Falls it catches: {___(test_y, guesses) * 100:.1f}% of them")')),
      think="Which score counts, of the real falls, how many were caught?", search="recall_score"),
    R("Train the fall finder", "fell.py", "Compare accuracy with the baseline, then read the recall.", ex("fell"), "fell.json",
      guess=("The baseline is right almost every time and catches no falls. What about the forest?", ["About as accurate, and it catches about half the falls", "Perfect", "Less accurate than the baseline"], 0, ex("fell_guess", "")),
      recall=("Why is accuracy not enough for a rare class?", ["It is too slow", "Always saying the common answer gets a high accuracy and finds none of the rare ones", "Accuracy can't count"], 1, "For something rare, ask how many of the rare ones you catch: that is recall.")),
    C("Leave out where it was found", "fell.py", "An experiment: without latitude and longitude, can it still tell?",
      "The inputs line now has 2 names. The tab shows no white dot.",
      'inputs = ["log_mass", "year", "lat", "long"]', 'inputs = ["log_mass", "year"]'),
    R("Train without the place", "fell.py", "Compare the recall with the place.", ex("fell2"), "fell.json"),
    C("Make the falls count more", "fell.py", "class_weight=\"balanced\" makes each rare fall count as much as many finds in training. An experiment: does it catch more?",
      "The forest line now ends with class_weight=\"balanced\". The tab shows no white dot.",
      "forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=5, random_state=0)", 'forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=5, random_state=0, class_weight="balanced")'),
    R("Train with balanced weights", "fell.py", "Compare both numbers with the run before.", ex("fell3"), "fell.json",
      guess=("With the falls weighted up, what happens?", ["It catches more falls, and is right a little less often", "Both get better", "Nothing changes"], 0, ex("fell3_guess", "")),
      recall=("What does class_weight=\"balanced\" trade?", ["Speed for accuracy", "Some accuracy for catching more of the rare class", "Nothing"], 1, "Weighting the rare class makes the model say it more: more caught, more false alarms. As with the spam line, you choose the trade.")),
]}

m6 = {"title": "Do it again on new data: odd planets", "goal": "By the end of this part you will have used an isolation forest on new data, with less help: planets found around other stars, and the oddest of them.", "steps": [
    W("Load the planets", "planets.py", "New data: 1,035 planets found around other stars, with how long their year is (orbital_period, in days) and how far away they are (distance, in parsecs: 1 parsec is about 3.26 light years).",
      "Some lines in colour, with words in place of the ___. The tab of planets.py shows no white dot.", PLAN1,
      "The list comes from NASA's Exoplanet Archive, shared by the seaborn project. Orbits go from hours to thousands of years, so a log again.",
      blanks=blank(PLAN1, ('df = df.dropna(subset=["orbital_period", "distance"])', 'df = df.___(subset=["orbital_period", "distance"])'), ('df["log_orbit"] = np.log10(df["orbital_period"])', 'df["log_orbit"] = np.___(df["orbital_period"])')),
      think="Which method drops rows with a gap? And which numpy function gives the log in base 10?"),
    R("Load the planets", "planets.py", "How many have an orbit and a distance?", ex("plan_load"), "clean_planets.csv"),
    W("Find the oddest planets", "planets.py", "The same model as for the meteorites, with 1 in 100 odd.",
      "Some more lines in colour, with words in place of the ___. The tab shows no white dot.", PLAN2,
      "`decision_function`: the lower, the odder, as before.",
      blanks=blank(PLAN2, ('forest = IsolationForest(n_estimators=200, contamination=0.01, random_state=0)', 'forest = ___(n_estimators=200, contamination=0.01, random_state=0)'), ('df["oddness"] = forest.decision_function(df[inputs])', 'df["oddness"] = forest.___(df[inputs])')),
      think="Which model isolates odd points? And which method gives each one its oddness score?"),
    R("Meet the odd planets", "planets.py", "Read the table: what makes each one odd?", ex("plan"), "odd_planets.csv",
      guess=("What do you think makes a planet odd here?", ["A normal orbit and distance", "A very long year, or very far away, or found in an unusual way", "Its name"], 1, ex("plan_guess", "")),
      recall=("What did you do again on the planets, with less help?", ["Trained a classifier", "Cleaned, took logs, and found the oddest with an isolation forest", "Nothing new"], 1, "The same idea on new data: no labels, just what is unlike the rest.")),
    C("Ignore the year found", "planets.py", "Your own experiment: only the orbit and the distance.",
      "The inputs line now has 2 names. The tab shows no white dot.",
      'inputs = ["log_orbit", "log_distance", "year"]', 'inputs = ["log_orbit", "log_distance"]'),
    R("Find the odd planets again", "planets.py", "Which ones are still odd?", ex("plan2"), "odd_planets.csv"),
]}

course = {
    "idea": {
        "title": "Strange Space Rocks",
        "pitch": "Map 45,716 real meteorites, catch the data's mistakes, let an isolation forest find the strangest rocks on Earth, then hunt for odd planets around other stars.",
        "whyItFits": "Anomaly detection: finding what is unlike the rest, with no labels. Real space rocks from NASA's list, a world map drawn from two columns, a lesson on how data is collected, and a rare class where accuracy lies.",
        "skillsTaught": ["Finding data mistakes", "Maps from latitude and longitude", "Log scales", "Isolation forests", "How collection shapes data", "Rare classes and recall"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that clean NASA's meteorite list, draw a world map of finds and falls, find the strangest meteorites with an isolation forest, tell falls from finds with recall, and find the oddest planets.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Strange Space Rocks"},
            {"kind": "chart", "label": "A world map of meteorites"},
            {"kind": "table", "label": "The data's mistakes"},
            {"kind": "table", "label": "The strangest meteorites"},
            {"kind": "table", "label": "The oddest planets"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
