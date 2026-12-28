# Builds src/core/courses/olympic-sport.json. Run: python3 build.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

URL = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/master/data/2021/2021-07-27/olympics.csv"
PENGUINS = "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/penguins.csv"
SPORTS = 'sports = ["Gymnastics", "Basketball", "Swimming", "Weightlifting", "Rowing"]'
SPLIT = 'train_x, test_x, train_y, test_y = train_test_split(df[inputs], df["sport"], test_size=0.25, random_state=42, stratify=df["sport"])'

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_olympics.csv")
print(df.shape)
print(f"Different athletes: {df['id'].nunique()}")
print(f"Rows for Michael Phelps: {(df['name'] == 'Michael Fred Phelps, II').sum()}")
print(df[["height", "weight"]].isna().mean().round(2))
missing = df.groupby(df["year"] // 20 * 20)["height"].apply(lambda h: h.isna().mean()).round(2)
print(missing)
missing.to_csv("missing_by_years.csv")
'''
CLEAN = f'''
import pandas as pd

df = pd.read_csv("raw_olympics.csv")
df = df[df["year"] >= 1960].dropna(subset=["height", "weight"])
{SPORTS}
df = df[df["sport"].isin(sports)]
df = df.drop_duplicates("id")
df["male"] = (df["sex"] == "M").astype(int)
print(f"{{len(df)}} athletes")
print(df["sport"].value_counts())
df.to_csv("athletes.csv", index=False)
'''
BODIES = '''
import pandas as pd
import matplotlib.pyplot as plt

df = pd.read_csv("athletes.csv")
print(df.groupby(["sport", "sex"])[["height", "weight"]].mean().round(0))
for sport, group in df.groupby("sport"):
    plt.scatter(group["height"], group["weight"], s=3, alpha=0.3, label=sport)
plt.xlabel("height (cm)")
plt.ylabel("weight (kg)")
plt.legend(markerscale=5)
plt.savefig("bodies.png")
'''
KNN = f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.neighbors import KNeighborsClassifier
from sklearn.metrics import accuracy_score

df = pd.read_csv("athletes.csv")
inputs = ["height", "weight", "male"]
{SPLIT}
most = train_y.mode()[0]
print(f"Always say {{most}}: {{(test_y == most).mean() * 100:.1f}}% right")
scaler = StandardScaler().fit(train_x)
knn = KNeighborsClassifier(n_neighbors=1)
knn.fit(scaler.transform(train_x), train_y)
right = accuracy_score(test_y, knn.predict(scaler.transform(test_x))) * 100
print(f"{{knn.n_neighbors}} nearest athletes: {{right:.1f}}% right")
json.dump({{"knn_accuracy": round(right, 1)}}, open("knn.json", "w"))
'''
MINE = '''
import pandas as pd
from sklearn.preprocessing import StandardScaler
from sklearn.neighbors import KNeighborsClassifier

df = pd.read_csv("athletes.csv")
inputs = ["height", "weight", "male"]
scaler = StandardScaler().fit(df[inputs])
knn = KNeighborsClassifier(n_neighbors=25)
knn.fit(scaler.transform(df[inputs]), df["sport"])
me = {
    "height": 178,
    "weight": 72,
    "male": 1,
}
chances = knn.predict_proba(scaler.transform(pd.DataFrame([me])[inputs]))[0]
ranked = sorted(zip(knn.classes_, chances), key=lambda pair: -pair[1])
for sport, chance in ranked:
    print(f"{sport}: {chance * 100:.0f}%")
with open("my_sport.txt", "w") as f:
    f.write(f"{me}\\n{ranked[0][0]}\\n")
'''
FOREST = f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, confusion_matrix

pd.set_option("display.max_columns", 10, "display.width", 200)
df = pd.read_csv("athletes.csv")
inputs = ["height", "weight", "male", "age"]
df = df.dropna(subset=inputs)
{SPLIT}
forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=20, random_state=0)
forest.fit(train_x, train_y)
guesses = forest.predict(test_x)
print(f"Forest: {{accuracy_score(test_y, guesses) * 100:.1f}}% right")
table = pd.DataFrame(confusion_matrix(test_y, guesses, labels=forest.classes_), index=forest.classes_, columns=forest.classes_)
print(table)
json.dump({{"forest_accuracy": round(accuracy_score(test_y, guesses) * 100, 1)}}, open("forest.json", "w"))
'''
PENG1 = f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.neighbors import KNeighborsClassifier
from sklearn.metrics import accuracy_score

df = pd.read_csv("{PENGUINS}")
inputs = ["bill_length_mm", "bill_depth_mm", "flipper_length_mm", "body_mass_g"]
df = df.dropna(subset=inputs)
print(f"{{len(df)}} penguins")
print(df["species"].value_counts())
df.to_csv("penguins.csv", index=False)
'''
PENG2 = '''
train_x, test_x, train_y, test_y = train_test_split(df[inputs], df["species"], test_size=0.25, random_state=42, stratify=df["species"])
most = train_y.mode()[0]
scaler = StandardScaler().fit(train_x)
knn = KNeighborsClassifier(n_neighbors=5)
knn.fit(scaler.transform(train_x), train_y)
right = accuracy_score(test_y, knn.predict(scaler.transform(test_x))) * 100
print(f"Always say {most}: {(test_y == most).mean() * 100:.1f}% right. {knn.n_neighbors} nearest penguins: {right:.1f}% right")
json.dump({"penguin_accuracy": round(right, 1)}, open("penguins.json", "w"))
'''

m1 = {"title": "Get the athletes", "goal": "By the end of this part you will have athletes.csv: every Olympian since 1960 in five sports with very different bodies, once each, with height and weight.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy. This one is big, about 40 MB.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading 120 years of Olympians...")
df = pd.read_csv(url)
df.to_csv("raw_olympics.csv", index=False)
print(f"Saved {{len(df)}} rows to raw_olympics.csv")
''',
      "Every athlete at the Olympic Games from 1896 to 2016, collected from sports-reference.com and shared by the TidyTuesday project. One row is one athlete in one event: a swimmer in 5 races has 5 rows."),
    R("Download the Olympians", "fetch_data.py", "Wait for the download: the file is big.", ex("fetch"), "raw_olympics.csv"),
    W("Look at the Olympians", "look.py", "Before a model, you look: rows against people, and what is missing when.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`nunique()` counts the different ids: different athletes. `isna().mean()` is the share of empty cells. `df[\"year\"] // 20 * 20` rounds each year down to 1880, 1900, 1920…, and groupby gives each 20 years' share of missing heights.",
      blanks=blank(LOOK, ("print(f\"Different athletes: {df['id'].nunique()}\")", "print(f\"Different athletes: {df['id'].___()}\")")),
      think="Which pandas method counts the different values in a column?"),
    R("Look at the Olympians", "look.py", "Read Michael Phelps's line, then the missing heights by years.", ex("look"), "missing_by_years.csv",
      guess=("One row is one athlete in one event. How many rows do you think Michael Phelps has?", ["1", "About 30", "About 500"], 1, ex("look_guess", "")),
      recall=("Why count athletes with drop_duplicates before you train?", ["To make it faster", "One row is one event: a swimmer with 30 events would count 30 times", "Duplicates are errors"], 1, "A model learns from rows. One person in 30 rows would weigh 30 times as much as anyone else.")),
    W("Keep five sports, one row per athlete", "clean.py", "Five sports with very different bodies, since 1960 (when heights were noted), and each athlete once.",
      "Some lines in colour, with a word in place of the ___. The tab of clean.py shows no white dot.", CLEAN,
      "`isin(sports)` keeps the rows of the five sports. `drop_duplicates(\"id\")` keeps each athlete's first row. male is 1 for men and 0 for women: a model needs numbers.",
      blanks=blank(CLEAN, ('df = df[df["sport"].isin(sports)]', 'df = df[df["sport"].___(sports)]')),
      think="Which pandas method keeps the rows whose value is in a list?"),
    R("Clean the Olympians", "clean.py", "How many athletes in each sport?", ex("clean"), "athletes.csv"),
]}

m2 = {"title": "Bodies by sport", "goal": "By the end of this part you will have a picture of every athlete's height and weight, coloured by sport, and seen that each sport has its own body.", "steps": [
    W("Draw height against weight, by sport", "bodies.py", "Before a model, your eyes: if the sports sit in different places, a model can tell them apart.",
      "Some lines in colour. The tab of bodies.py shows no white dot.", BODIES,
      "The first print is each sport's average height and weight, for women (F) and men (M). The loop draws each sport in its own colour, with its name in the legend."),
    R("Draw the bodies", "bodies.py", "Find each sport's place in the picture.", ex("bodies"), "bodies.png",
      look="Gymnasts sit at the bottom left: short and light. Basketball players at the top right. Weightlifters are short but heavy, and rowers and swimmers overlap in the middle.",
      guess=("Which sport do you think has the tallest men on average?", ["Rowing", "Basketball", "Swimming"], 1, ex("bodies_guess", ""))),
    C("Draw the women only", "bodies.py", "Men and women overlap in the picture. Draw the women alone: are the sports still in their own places?",
      "The read_csv line now keeps male == 0. The tab shows no white dot.",
      'df = pd.read_csv("athletes.csv")', 'df = pd.read_csv("athletes.csv").query("male == 0")'),
    R("Draw the women", "bodies.py", "Compare with the picture of everyone.", ex("women"), "bodies.png",
      look="The same order with smaller bodies: gymnasts small and light, basketball players tall, weightlifters short and heavy. Each sport still has its own place."),
]}

m3 = {"title": "The nearest athletes", "goal": "By the end of this part you will have guessed each athlete's sport from the athletes most like them, and found how many neighbours to ask.", "steps": [
    W("Ask the nearest athlete", "knn.py", "k nearest neighbours is the simplest model: to guess your sport, find the athletes most like you in height, weight and sex, and take their sport.",
      "Some lines in colour, with words in place of the ___. The tab of knn.py shows no white dot.", KNN,
      "The baseline always says the most common sport (`mode()`). Height in cm and weight in kg are on different scales, so the scaler comes first: it puts each input at an average of 0 and a spread of 1. `KNeighborsClassifier(n_neighbors=1)` takes the sport of the one nearest training athlete.",
      blanks=blank(KNN, ('knn.fit(scaler.transform(train_x), train_y)', 'knn.___(scaler.___(train_x), train_y)')),
      think="Which method trains? And which scaler method uses what it learned to scale new numbers?", search="KNeighborsClassifier"),
    R("Ask one neighbour", "knn.py", "Compare with the baseline.", ex("knn1"), "knn.json",
      guess=("The baseline always says the most common sport. How will one nearest athlete do?", ["Worse than the baseline", "Better, about 54%", "Perfect"], 1, ex("knn1_guess", ""))),
    C("Ask 25 neighbours", "knn.py", "One neighbour can be an odd one. 25 neighbours vote: the sport most of them do wins.",
      "The knn line now says n_neighbors=25. The tab shows no white dot.",
      "knn = KNeighborsClassifier(n_neighbors=1)", "knn = KNeighborsClassifier(n_neighbors=25)"),
    R("Ask 25 neighbours", "knn.py", "Compare with one neighbour.", ex("knn25"), "knn.json",
      guess=("25 neighbours vote instead of 1. What happens?", ["It gets better", "It gets worse", "No change"], 0, ex("knn25_guess", "")),
      recall=("Why do 25 neighbours do better than 1?", ["They are faster", "One neighbour can be an odd case; a vote of 25 follows the pattern", "25 is always best"], 1, "One nearest neighbour copies every odd athlete: it overfits. A vote smooths that out.")),
    C("Ask 100 neighbours", "knn.py", "If 25 beat 1, do 100 beat 25?",
      "The knn line now says n_neighbors=100. The tab shows no white dot.",
      "knn = KNeighborsClassifier(n_neighbors=25)", "knn = KNeighborsClassifier(n_neighbors=100)"),
    R("Ask 100 neighbours", "knn.py", "Compare with 25.", ex("knn100"), "knn.json"),
]}

m4 = {"title": "Which sport fits you?", "goal": "By the end of this part you will have given the model your own height and weight and read the chance of each sport for your body.", "steps": [
    W("Describe your body", "my_sport.py", "The model learns from every athlete now, and gives the chance of each sport for one body: yours, when you change the numbers.",
      "Some lines in colour. The tab of my_sport.py shows no white dot.", MINE,
      "`predict_proba` gives one chance per sport: the share of your 25 nearest athletes in it. `sorted(..., key=lambda pair: -pair[1])` puts the biggest chance first."),
    R("Find your sport", "my_sport.py", "A 178 cm, 72 kg man.", ex("mine1"), "my_sport.txt"),
    C("Try a tall body", "my_sport.py", "An experiment: 200 cm.",
      "The height line now says 200. The tab shows no white dot.", '"height": 178,', '"height": 200,'),
    R("Find the tall body's sport", "my_sport.py", "Which sport wins now?", ex("mine2"), "my_sport.txt",
      guess=("200 cm and 72 kg: tall and very light. Which sport do you think wins?", ["Weightlifting", "Basketball", "Swimming"], 2, ex("mine2_guess", ""))),
    C("Put in your own body", "my_sport.py", "Now a short body, 160 cm, to see the other end. Then put in your own height and weight.",
      "The height line now says 160. The tab shows no white dot.", '"height": 200,', '"height": 160,'),
    R("Find the short body's sport", "my_sport.py", "Then change the numbers to your own and run it again.", ex("mine3"), "my_sport.txt"),
]}

m5 = {"title": "A forest, and who gets mixed up", "goal": "By the end of this part you will have trained a forest with age as well, and read a confusion matrix: which sports the model mixes up, and why.", "steps": [
    W("Train a forest and count its mix-ups", "forest.py", "A forest can use age too, and a confusion matrix shows each sport's real athletes and where they were guessed.",
      "Some lines in colour, with a word in place of the ___. The tab of forest.py shows no white dot.", FOREST,
      "Trees don't need scaling: each question is about one input. `confusion_matrix(real, guesses, labels=…)` counts, for each real sport (a row), how many were guessed as each sport (a column).",
      blanks=blank(FOREST, ('table = pd.DataFrame(confusion_matrix(test_y, guesses, labels=forest.classes_), index=forest.classes_, columns=forest.classes_)', 'table = pd.DataFrame(___(test_y, guesses, labels=forest.classes_), index=forest.classes_, columns=forest.classes_)')),
      think="Which scikit-learn function counts each real class against each guessed class?", search="confusion_matrix"),
    R("Train the forest", "forest.py", "Read the score, then the table row by row.", ex("forest"), "forest.json",
      guess=("Which two sports do you think the forest mixes up the most?", ["Gymnastics and Basketball", "Rowing and Swimming", "Weightlifting and Basketball"], 1, ex("forest_guess", "")),
      recall=("What does a confusion matrix show that one accuracy number doesn't?", ["How fast it runs", "Which classes are mixed up with which, and how often", "The best number of trees"], 1, "Accuracy is one number for all. The matrix shows where the mistakes are: here, between similar bodies.")),
    C("Leave out age", "forest.py", "An experiment: does age help? Gymnasts are often young; rowers older.",
      "The inputs line now has 3 names. The tab shows no white dot.",
      'inputs = ["height", "weight", "male", "age"]', 'inputs = ["height", "weight", "male"]'),
    R("Train without age", "forest.py", "Compare the score with age.", ex("forest3"), "forest.json"),
]}

m6 = {"title": "A sport with every body", "goal": "By the end of this part you will have added Athletics, the sport with sprinters, jumpers and throwers, and seen why one label can hide many groups.", "steps": [
    C("Add Athletics", "clean.py", "An experiment: Athletics is running, jumping and throwing. Add it to the sports.",
      "The sports line now has Athletics at the end. The tab shows no white dot.",
      SPORTS, 'sports = ["Gymnastics", "Basketball", "Swimming", "Weightlifting", "Rowing", "Athletics"]'),
    R("Clean again, with Athletics", "clean.py", "How many athletes is Athletics alone?", ex("clean6"), "athletes.csv"),
    C("Go back to 25 neighbours", "knn.py", "25 did as well as 100, and it is faster. Set it back before you score six sports.",
      "The knn line says n_neighbors=25 again. The tab shows no white dot.",
      "knn = KNeighborsClassifier(n_neighbors=100)", "knn = KNeighborsClassifier(n_neighbors=25)"),
    R("Ask the neighbours again", "knn.py", "Compare the score with five sports.", ex("knn6"), "knn.json",
      guess=("With Athletics added, what happens to the score?", ["It goes up: more data", "It falls a lot", "It stays the same"], 1, ex("knn6_guess", ""))),
    C("Put age back", "forest.py", "Age helped: put it back before you train on six sports.",
      "The inputs line has 4 names again. The tab shows no white dot.",
      'inputs = ["height", "weight", "male"]', 'inputs = ["height", "weight", "male", "age"]'),
    R("Train the forest again", "forest.py", "Look at the Athletics row and column.", ex("forest6"), "forest.json",
      recall=("Why is Athletics so hard to tell apart from the others?", ["Its athletes are slow", "It holds many kinds of bodies, from small runners to huge throwers, under one label", "It has fewer athletes"], 1, "One label can hide many groups. A model can only separate what has its own shape in the inputs.")),
]}

m7 = {"title": "Do it again on new data: penguins", "goal": "By the end of this part you will have used the nearest neighbours on new data, with less help: 342 penguins of three species, from their bills, flippers and weight.", "steps": [
    W("Load the penguins", "penguins.py", "New data: penguins measured by scientists in Antarctica. Can their measurements tell the species?",
      "Some lines in colour, with a word in place of the ___. The tab of penguins.py shows no white dot.", PENG1,
      "The Palmer penguins, collected by Dr. Kristen Gorman at Palmer Station, Antarctica. A few have no measurements: they are dropped.",
      blanks=blank(PENG1, ('df = df.dropna(subset=inputs)', 'df = df.___(subset=inputs)')),
      think="Which method drops the rows with a gap?"),
    R("Load the penguins", "penguins.py", "How many of each species?", ex("peng_load"), "penguins.csv"),
    W("Baseline and nearest neighbours", "penguins.py", "The same steps as for the athletes: split, baseline, scale, 5 neighbours.",
      "Some more lines in colour, with words in place of the ___. The tab shows no white dot.", PENG2,
      "Bills in millimetres and weight in grams: scaling matters a lot here.",
      blanks=blank(PENG2, ('scaler = StandardScaler().fit(train_x)', 'scaler = ___().fit(train_x)'), ('knn.fit(scaler.transform(train_x), train_y)', 'knn.___(scaler.transform(train_x), train_y)')),
      think="Which tool scales? And which method trains the neighbours?"),
    R("Tell the penguins apart", "penguins.py", "Compare with the athletes.", ex("peng"), "penguins.json",
      guess=("The athletes' sports were hard to tell apart. What about penguin species from their measurements?", ["About as hard, about 70%", "Almost perfect", "Worse than the baseline"], 1, ex("peng_guess", "")),
      recall=("What did you do again on the penguins, with less help?", ["Trained a network", "Cleaned, split, a baseline, scaled, and asked the nearest neighbours", "Nothing new"], 1, "The same steps on new data, on your own.")),
    C("Ask only one penguin", "penguins.py", "Your own experiment: 1 neighbour instead of 5.",
      "The knn line now says n_neighbors=1. The tab shows no white dot.", "knn = KNeighborsClassifier(n_neighbors=5)", "knn = KNeighborsClassifier(n_neighbors=1)"),
    R("Ask one penguin", "penguins.py", "Does one neighbour do worse here too?", ex("peng1"), "penguins.json"),
]}

course = {
    "idea": {
        "title": "Which Olympic Sport Fits You?",
        "pitch": "Guess an Olympian's sport from their height, weight and age, with the athletes most like them, then put in your own body and see which sport fits you.",
        "whyItFits": "120 years of real Olympians, and a question about you. The nearest neighbours are the simplest model to understand, the confusion matrix shows which bodies get mixed up, and Athletics shows why one label can hide many groups.",
        "skillsTaught": ["One row per person", "Many classes at once", "k nearest neighbours", "Chances for each class", "Confusion matrices", "When one label hides many groups"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that clean the Olympians since 1960, guess the sport of five very different sports from body and age, read where the model gets mixed up, give your own body's best sport, and tell penguin species apart.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Which Olympic Sport Fits You?"},
            {"kind": "chart", "label": "Height and weight, by sport"},
            {"kind": "table", "label": "Your body: chance of each sport"},
            {"kind": "table", "label": "Who gets mixed up"},
            {"kind": "text", "label": "Penguins, told apart"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6, m7],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
