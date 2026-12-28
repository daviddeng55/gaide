# Builds src/core/courses/swift-eras.json. Run: python3 build.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

URL = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2023/2023-10-17/taylor_album_songs.csv"
CANDY = "https://raw.githubusercontent.com/fivethirtyeight/data/master/candy-power-ranking/candy-data.csv"
SOUND = 'sound = ["danceability", "energy", "loudness", "speechiness", "acousticness", "valence", "tempo"]'

LOOK = f'''
import pandas as pd

df = pd.read_csv("raw_songs.csv")
print(df.shape)
print(df[["album_name", "track_name", "energy", "acousticness"]].head())
print(df["album_name"].value_counts())
{SOUND}
print(df[sound].isna().sum())
df["album_name"].value_counts().to_csv("albums.csv")
'''
CLEAN = f'''
import pandas as pd

df = pd.read_csv("raw_songs.csv")
{SOUND}
df = df.dropna(subset=sound)
eras = {{
    "Taylor Swift": "country",
    "Fearless (Taylor's Version)": "country",
    "Speak Now": "country",
    "Red (Taylor's Version)": "country",
    "1989": "pop",
    "reputation": "pop",
    "Lover": "pop",
    "Midnights": "pop",
    "folklore": "folk",
    "evermore": "folk",
}}
df["era"] = df["album_name"].map(eras)
print(df["era"].value_counts())
df.to_csv("songs.csv", index=False)
'''
SOUNDS = f'''
import pandas as pd
import matplotlib.pyplot as plt

pd.set_option("display.max_columns", 10, "display.width", 200)
df = pd.read_csv("songs.csv")
{SOUND}
print(df.groupby("era")[sound].mean().round(2))
for era, songs in df.groupby("era"):
    plt.scatter(songs["acousticness"], songs["energy"], label=era)
plt.xlabel("acousticness")
plt.ylabel("energy")
plt.legend()
plt.savefig("eras.png")
'''
ONE = f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score

df = pd.read_csv("songs.csv")
{SOUND}
print(f"Always say country: {{(df['era'] == 'country').mean() * 100:.1f}}% right")
train_x, test_x, train_y, test_y = train_test_split(df[sound], df["era"], test_size=0.25, random_state=0, stratify=df["era"])
forest = RandomForestClassifier(n_estimators=200, random_state=0)
forest.fit(train_x, train_y)
right = accuracy_score(test_y, forest.predict(test_x)) * 100
print(f"On {{len(test_y)}} test songs: {{right:.1f}}% right")
json.dump({{"split_accuracy": round(right, 1)}}, open("one_split.json", "w"))
'''
MIX = '''
from sklearn.metrics import confusion_matrix

labels = ["country", "pop", "folk"]
print(pd.DataFrame(confusion_matrix(test_y, forest.predict(test_x), labels=labels), index=labels, columns=labels))
'''
CV = f'''
import json
import pandas as pd
from sklearn.model_selection import cross_val_score, StratifiedKFold
from sklearn.ensemble import RandomForestClassifier

df = pd.read_csv("songs.csv")
{SOUND}
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=0)
forest = RandomForestClassifier(n_estimators=200, random_state=0)
scores = cross_val_score(forest, df[sound], df["era"], cv=folds) * 100
print(f"Each fold: {{scores.round(1)}}")
print(f"Average: {{scores.mean():.1f}}%, give or take {{scores.std():.1f}}")
json.dump({{"cv_accuracy": round(scores.mean(), 1)}}, open("cv.json", "w"))
'''
IMPORT = '''
import matplotlib.pyplot as plt

forest.fit(df[sound], df["era"])
importance = pd.Series(forest.feature_importances_, index=sound).sort_values()
print(importance.round(2))
importance.plot.barh(title="What gives an era away")
plt.tight_layout()
plt.savefig("importance.png")
'''
CANDY1 = f'''
import json
import pandas as pd
from sklearn.model_selection import cross_val_score, KFold
from sklearn.ensemble import RandomForestRegressor

df = pd.read_csv("{CANDY}")
df = df[~df["competitorname"].isin(["One dime", "One quarter"])]
inputs = ["chocolate", "fruity", "caramel", "peanutyalmondy", "nougat", "crispedricewafer", "hard", "bar", "pluribus", "sugarpercent", "pricepercent"]
print(f"{{len(df)}} candies. The favourite: {{df.loc[df['winpercent'].idxmax(), 'competitorname']}}")
df.to_csv("candy.csv", index=False)
'''
CANDY2 = '''
folds = KFold(n_splits=5, shuffle=True, random_state=0)
forest = RandomForestRegressor(n_estimators=200, min_samples_leaf=3, random_state=0)
errors = -cross_val_score(forest, df[inputs], df["winpercent"], cv=folds, scoring="neg_mean_absolute_error")
guess = (df["winpercent"] - df["winpercent"].mean()).abs().mean()
print(f"The same guess for every candy: off by {guess:.1f} points. Forest: off by {errors.mean():.1f}, give or take {errors.std():.1f}")
forest.fit(df[inputs], df["winpercent"])
print(pd.Series(forest.feature_importances_, index=inputs).sort_values(ascending=False).head(3).round(2))
json.dump({"candy_mae": round(errors.mean(), 1)}, open("candy.json", "w"))
'''

m1 = {"title": "Get the songs", "goal": "By the end of this part you will have songs.csv: every song on 10 Taylor Swift albums with how it sounds, and its era: country, pop or folk.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the songs...")
df = pd.read_csv(url)
df.to_csv("raw_songs.csv", index=False)
print(f"Saved {{len(df)}} songs to raw_songs.csv")
''',
      "The songs of Taylor Swift's albums with Spotify's measures of their sound, from the taylor package for R, shared by the TidyTuesday project. danceability, energy, acousticness and valence (how happy it sounds) go from 0 to 1; tempo is in beats a minute."),
    R("Download the songs", "fetch_data.py", "Now the data is in your folder as raw_songs.csv.", ex("fetch"), "raw_songs.csv"),
    W("Look at the songs", "look.py", "Before a model, you look: how many songs, which albums, what is missing.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`value_counts()` counts the songs on each album. `isna().sum()` counts the gaps in each sound measure.",
      blanks=blank(LOOK, ('print(df["album_name"].value_counts())', 'print(df["album_name"].___())')),
      think="Which method counts how many rows have each value?"),
    R("Look at the songs", "look.py", "How many songs? How many albums?", ex("look"), "albums.csv",
      guess=("How many songs do you think the data has, on all its albums?", ["About 50", "About 200", "About 2,000"], 1, ex("look_guess", "")),
      recall=("Why does a small dataset need extra care?", ["It is faster", "With few rows, the test part is small, and its score depends on luck", "It has no gaps"], 1, "With 191 songs, a test of 48 songs can be easy or hard by chance. You will see it, and fix it.")),
    W("Give each album its era", "clean.py", "Ten albums are too many to start. Group them into three eras with very different sounds: country, pop and folk.",
      "Some lines in colour, with a word in place of the ___. The tab of clean.py shows no white dot.", CLEAN,
      "eras is a dictionary from each album to its era. `map(eras)` swaps each album name for its era.",
      blanks=blank(CLEAN, ('df["era"] = df["album_name"].map(eras)', 'df["era"] = df["album_name"].___(eras)')),
      think="Which pandas method swaps each value using a dictionary?"),
    R("Give the eras", "clean.py", "How many songs in each era?", ex("clean"), "songs.csv"),
]}

m2 = {"title": "Hear the eras in numbers", "goal": "By the end of this part you will have compared how each era sounds, in numbers and in a picture.", "steps": [
    W("Compare the eras", "sounds.py", "If the eras sound different, their numbers differ: average each measure by era.",
      "Some lines in colour. The tab of sounds.py shows no white dot.", SOUNDS,
      "`groupby(\"era\")[sound].mean()` is each era's average song. The loop draws each era in its own colour: acousticness across, energy up."),
    R("Compare the eras", "sounds.py", "Read the table: what makes each era its own?", ex("sounds"), "eras.png",
      look="Folk songs sit at the right and low: acoustic and calm. Pop sits at the left and higher: electronic and energetic. Country is spread in between.",
      guess=("Which era do you think is the most acoustic?", ["Country", "Pop", "Folk"], 2, ex("sounds_guess", ""))),
    C("Draw speechiness instead", "sounds.py", "An experiment: put speechiness, how much a song sounds like talking, across.",
      "The scatter line now uses songs[\"speechiness\"]. The tab shows no white dot.",
      '    plt.scatter(songs["acousticness"], songs["energy"], label=era)', '    plt.scatter(songs["speechiness"], songs["energy"], label=era)'),
    R("Draw speechiness against energy", "sounds.py", "Do the eras sit apart on this one too?", ex("sounds2"), "eras.png",
      look="Pop songs reach further to the right: more talking-like vocals. Folk and country stay at the left."),
]}

m3 = {"title": "One test, one score", "goal": "By the end of this part you will have trained a forest to tell the era from the sound, scored on one test part, against a baseline of always saying country.", "steps": [
    W("Train a forest and score it once", "one_split.py", "The usual way: keep a quarter of the songs back, train on the rest, score on the quarter.",
      "Some lines in colour, with a word in place of the ___. The tab of one_split.py shows no white dot.", ONE,
      "`random_state=0` picks which songs go to the test. Remember it: it matters more than you think.",
      blanks=blank(ONE, ('forest.fit(train_x, train_y)', 'forest.___(train_x, train_y)')),
      think="Which method trains the forest?"),
    R("Score it once", "one_split.py", "Compare with always saying country.", ex("one0"), "one_split.json",
      guess=("Always saying country is right 46.1% of the time. From the sound alone, how often will the forest be right?", ["About 50%", "About 70%", "About 99%"], 1, ex("one0_guess", ""))),
    W("See which eras it mixes up", "one_split.py", "A confusion matrix: for each real era (a row), how many test songs were guessed as each era (a column).",
      "Some more lines in colour. The tab shows no white dot.", MIX,
      "The same confusion_matrix as on the Olympic course, if you did it: right guesses on the diagonal."),
    R("Read the mix-ups", "one_split.py", "Which two eras get mixed up most?", ex("mix"), "one_split.json"),
]}

m4 = {"title": "The luck of the split", "goal": "By the end of this part you will have changed only which songs go to the test, and seen the score jump by over 12 points: with small data, one split is luck.", "steps": [
    C("Split the songs another way", "one_split.py", "An experiment: the same model, the same songs, only another shuffle for the test part.",
      "The split line now says random_state=1. The tab shows no white dot.",
      'train_x, test_x, train_y, test_y = train_test_split(df[sound], df["era"], test_size=0.25, random_state=0, stratify=df["era"])',
      'train_x, test_x, train_y, test_y = train_test_split(df[sound], df["era"], test_size=0.25, random_state=1, stratify=df["era"])'),
    R("Score the other split", "one_split.py", "Compare with the first split.", ex("one1"), "one_split.json",
      guess=("Only the shuffle changed. What happens to the score?", ["It stays the same", "It changes by a few tenths", "It jumps by over 10 points"], 2, ex("one1_guess", ""))),
    C("Split them a third way", "one_split.py", "One more shuffle.",
      "The split line now says random_state=4. The tab shows no white dot.",
      'train_x, test_x, train_y, test_y = train_test_split(df[sound], df["era"], test_size=0.25, random_state=1, stratify=df["era"])',
      'train_x, test_x, train_y, test_y = train_test_split(df[sound], df["era"], test_size=0.25, random_state=4, stratify=df["era"])'),
    R("Score the third split", "one_split.py", "Which of the three scores is the true one?", ex("one4"), "one_split.json",
      recall=("Why did the score change when only the split changed?", ["The model got worse", "With 48 test songs, which songs land in the test decides much of the score", "It is a bug"], 1, "A small test part is a small sample: some splits are easy, some hard. One split's score is partly luck.")),
]}

m5 = {"title": "Cross-validation: every song tests once", "goal": "By the end of this part you will have scored the forest with cross-validation, five tests that each use a different fifth of the songs, and an honest average with how much it varies.", "steps": [
    W("Score it five times", "cv.py", "Cut the songs into 5 parts (folds). Train on 4, test on the 5th, five times, so every song is tested once. The average is fairer than any one split.",
      "Some lines in colour, with words in place of the ___. The tab of cv.py shows no white dot.", CV,
      "`StratifiedKFold(n_splits=5, shuffle=True)` cuts the songs into 5 folds with the same share of each era. `cross_val_score` trains and scores the forest once per fold. `.std()` says how far the five scores usually are from their average.",
      blanks=blank(CV, ('scores = cross_val_score(forest, df[sound], df["era"], cv=folds) * 100', 'scores = ___(forest, df[sound], df["era"], cv=folds) * 100'), ('folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=0)', 'folds = StratifiedKFold(n_splits=___, shuffle=True, random_state=0)')),
      think="Which scikit-learn function trains and scores once per fold? And how many folds does the step ask for?", search="cross_val_score"),
    R("Cross-validate", "cv.py", "Read the five scores, then the average.", ex("cv5"), "cv.json",
      guess=("Five folds, five scores. How far apart do you think they are?", ["All the same", "Spread over about 15 points"], 1, ex("cv5_guess", "")),
      recall=("What does cross-validation give you that one split doesn't?", ["A faster model", "Every row tested once, an average score, and how much it varies", "More data"], 1, "Five tests instead of one: the average is fairer, and the spread tells you how much to trust it.")),
    C("Use 10 folds", "cv.py", "An experiment: 10 folds. Each test is smaller, and there are more of them.",
      "The folds line now says n_splits=10. The tab shows no white dot.",
      "folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=0)", "folds = StratifiedKFold(n_splits=10, shuffle=True, random_state=0)"),
    R("Cross-validate with 10 folds", "cv.py", "Compare the average and the spread with 5 folds.", ex("cv10"), "cv.json"),
]}

m6 = {"title": "What gives an era away", "goal": "By the end of this part you will know which sound measures tell the eras apart the most.", "steps": [
    W("Rank the measures", "cv.py", "Cross-validation scored the forest; now train it once on every song and ask what it leaned on.",
      "Some more lines in colour. The tab shows no white dot.", IMPORT,
      "`feature_importances_` holds one number per measure, adding up to 1. The bigger, the more the trees used it."),
    R("Rank the measures", "cv.py", "Read the list from the bottom up.", ex("importance"), "importance.png",
      look="The longest bars are speechiness, loudness and acousticness: how much talking, how loud, how acoustic. Tempo hardly matters.",
      guess=("Which measure do you think helps the most?", ["Tempo", "Speechiness: how much the song sounds like talking", "Valence: how happy it sounds"], 1, ex("importance_guess", ""))),
]}

m7 = {"title": "Two more experiments: albums, and one measure less", "goal": "By the end of this part you will have asked the forest for the album itself, 10 choices instead of 3, and taken away the measure it leaned on most.", "steps": [
    C("Predict the album, not the era", "cv.py", "An experiment: the same cross-validation, with album_name as the answer.",
      "The scores line now uses df[\"album_name\"]. The tab shows no white dot.",
      'scores = cross_val_score(forest, df[sound], df["era"], cv=folds) * 100', 'scores = cross_val_score(forest, df[sound], df["album_name"], cv=folds) * 100'),
    R("Guess the album", "cv.py", "Compare with the eras.", ex("album"), "importance.png",
      guess=("10 albums instead of 3 eras. How will the score do?", ["About the same", "Much lower: albums of one era sound alike"], 1, ex("album_guess", ""))),
    C("Back to the eras", "cv.py", "Back to three eras, the question the sound can answer.",
      "The scores line uses df[\"era\"] again. The tab shows no white dot.",
      'scores = cross_val_score(forest, df[sound], df["album_name"], cv=folds) * 100', 'scores = cross_val_score(forest, df[sound], df["era"], cv=folds) * 100'),
    R("Cross-validate the eras again", "cv.py", "The score you trust for this model.", ex("back"), "importance.png"),
    C("Leave out speechiness", "cv.py", "An experiment: if speechiness helps most, how much does the score fall without it?",
      "The sound line no longer has speechiness. The tab shows no white dot.",
      'sound = ["danceability", "energy", "loudness", "speechiness", "acousticness", "valence", "tempo"]', 'sound = ["danceability", "energy", "loudness", "acousticness", "valence", "tempo"]'),
    R("Cross-validate without speechiness", "cv.py", "Compare the average with all seven measures.", ex("nospeech"), "importance.png"),
]}

m8 = {"title": "Do it again on new data: Halloween candy", "goal": "By the end of this part you will have used cross-validation on new data, with less help: 83 candies, and what makes people pick one over another.", "steps": [
    W("Load the candy", "candy.py", "New data, even smaller: 85 candies, and how often people picked each in a face-off with another. Two are coins, as a joke: they go.",
      "Some lines in colour, with a word in place of the ___. The tab of candy.py shows no white dot.", CANDY1,
      "The candy ranking is from FiveThirtyEight. winpercent is how often people picked it, from 0 to 100. Most columns are 1 if the candy has it (chocolate, caramel…); sugarpercent and pricepercent go from 0 to 1. `~` means not.",
      blanks=blank(CANDY1, ('df = df[~df["competitorname"].isin(["One dime", "One quarter"])]', 'df = df[~df["competitorname"].___(["One dime", "One quarter"])]')),
      think="Which method checks if each value is in a list?"),
    R("Load the candy", "candy.py", "Which candy wins?", ex("candy_load"), "candy.csv"),
    W("Cross-validate a forest on the candy", "candy.py", "With 83 rows, one split would be pure luck: use cross-validation from the start. The answer is a number, so the score is the average error.",
      "Some more lines in colour, with words in place of the ___. The tab shows no white dot.", CANDY2,
      "`KFold` is the plain version, for a number answer. `scoring=\"neg_mean_absolute_error\"` scores each fold by its average error; scikit-learn makes it negative (bigger is better), so the minus turns it back.",
      blanks=blank(CANDY2, ('errors = -cross_val_score(forest, df[inputs], df["winpercent"], cv=folds, scoring="neg_mean_absolute_error")', 'errors = -___(forest, df[inputs], df["winpercent"], cv=folds, scoring="neg_mean_absolute_error")'), ('folds = KFold(n_splits=5, shuffle=True, random_state=0)', 'folds = KFold(n_splits=___, shuffle=True, random_state=0)')),
      think="Which function scores once per fold? And how many folds?"),
    R("Cross-validate the candy", "candy.py", "Compare with the same guess for every candy, then read what matters.", ex("candy"), "candy.json",
      guess=("What do you think matters most for a candy to win?", ["Being fruity", "Chocolate", "Being hard"], 1, ex("candy_guess", "")),
      recall=("What did you do again on the candy, with less help?", ["One split and a score", "Cleaned, cross-validated with an average and a spread, and read what mattered", "Nothing new"], 1, "Small data, cross-validation from the start: the same idea on new data.")),
    C("Use 10 folds on the candy", "candy.py", "Your own experiment: 10 folds.",
      "The folds line now says n_splits=10. The tab shows no white dot.", "folds = KFold(n_splits=5, shuffle=True, random_state=0)", "folds = KFold(n_splits=10, shuffle=True, random_state=0)"),
    R("Cross-validate with 10 folds", "candy.py", "Does the average move? The spread?", ex("candy10"), "candy.json"),
]}

course = {
    "idea": {
        "title": "Taylor Swift Era Detective",
        "pitch": "Teach a forest to hear which era a Taylor Swift song is from, country, pop or folk, from Spotify's measures of its sound, and learn why small data needs cross-validation.",
        "whyItFits": "A dataset you can hear, and small enough to show a trap most courses skip: with 191 songs, the test score jumps by over 12 points just by shuffling. Cross-validation fixes it, and the candy face-off ends it.",
        "skillsTaught": ["Grouping labels into classes", "Comparing classes by their averages", "The luck of one split", "Cross-validation", "Feature importance", "Many classes against few"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that sort 191 songs into three eras, compare how each era sounds, show one split's luck, cross-validate a forest to an honest score with its spread, find what gives an era away, and rank Halloween candy.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Taylor Swift Era Detective"},
            {"kind": "chart", "label": "Acousticness against energy, by era"},
            {"kind": "table", "label": "Three splits, three scores"},
            {"kind": "table", "label": "Five folds and the average"},
            {"kind": "chart", "label": "What gives an era away"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6, m7, m8],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
