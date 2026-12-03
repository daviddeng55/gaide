# Builds src/core/courses/ramen-rating.json. Run: python3 ramen-rating.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

URL = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2019/2019-06-04/ramen_ratings.csv"
COFFEE = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2020/2020-07-07/coffee_ratings.csv"

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_ramen.csv")
print(df.shape)
print(df.head())
print(df["stars"].describe().round(2))
print(df["style"].value_counts())
df = df.dropna(subset=["stars", "variety"])
df.to_csv("ramen.csv", index=False)
print(f"Kept {len(df)} rated ramen")
'''
COUNTRY = '''
import pandas as pd
import matplotlib.pyplot as plt

df = pd.read_csv("ramen.csv")
by_country = df.groupby("country")["stars"].agg(["mean", "count"])
by_country = by_country[by_country["count"] >= 50].sort_values("mean")
print(by_country.round(2))
by_country["mean"].plot.barh(title="Average stars, countries with 50 or more ramen")
plt.tight_layout()
plt.savefig("countries.png")
'''
BASE = '''
import json
import pandas as pd
from sklearn.model_selection import train_test_split

df = pd.read_csv("ramen.csv")
train, test = train_test_split(df, test_size=0.25, random_state=0)
guess = train["stars"].mean()
off = (test["stars"] - guess).abs().mean()
print(f"Guess {guess:.2f} stars for every ramen: off by {off:.3f} stars on average")
json.dump({"baseline_error": round(off, 3)}, open("baseline.json", "w"))
'''
WORDS = '''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error

df = pd.read_csv("ramen.csv")
df["text"] = df["variety"]
train, test = train_test_split(df, test_size=0.25, random_state=0)
words = CountVectorizer(min_df=5)
train_x = words.fit_transform(train["text"])
test_x = words.transform(test["text"])
model = Ridge(alpha=5)
model.fit(train_x, train["stars"])
off = mean_absolute_error(test["stars"], model.predict(test_x))
print(f"From the words: off by {off:.3f} stars on average")
json.dump({"words_error": round(off, 3)}, open("words.json", "w"))
'''
WEIGHTS = '''
weights = pd.Series(model.coef_, index=words.get_feature_names_out()).sort_values()
print("Words that pull the stars down:", weights.head(6).round(2).to_dict())
print("Words that push the stars up:", weights.tail(6).round(2).to_dict())
'''
MINE = '''
mine = pd.DataFrame({"variety": ["Spicy Chicken Cup Noodle"], "brand": ["Nissin"], "country": ["Japan"], "style": ["Cup"]})
mine["text"] = mine["variety"]
print(f"Your ramen: {model.predict(words.transform(mine['text']))[0]:.2f} stars")
'''
GREAT = '''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score

df = pd.read_csv("ramen.csv")
df["text"] = df["variety"] + " " + df["brand"].str.replace(" ", "_") + " from_" + df["country"].str.replace(" ", "_") + " style_" + df["style"].fillna("none")
df["great"] = df["stars"] >= 4
train, test = train_test_split(df, test_size=0.25, random_state=0)
print(f"Always say not great: {(~test['great']).mean() * 100:.1f}% right")
words = CountVectorizer(min_df=5)
model = LogisticRegression(max_iter=1000)
model.fit(words.fit_transform(train["text"]), train["great"])
right = accuracy_score(test["great"], model.predict(words.transform(test["text"]))) * 100
print(f"Great or not, from the words: {right:.1f}% right")
json.dump({"great_accuracy": round(right, 1)}, open("great.json", "w"))
'''
COFFEE1 = f'''
import pandas as pd

df = pd.read_csv("{COFFEE}")
df = df[df["total_cup_points"] > 0]
print(f"{{len(df)}} coffees, scored by trained tasters out of 100")
print(df["total_cup_points"].describe().round(2))
by_country = df.groupby("country_of_origin")["total_cup_points"].agg(["mean", "count"])
print(by_country[by_country["count"] >= 30].sort_values("mean").round(2))
df.to_csv("coffee.csv", index=False)
'''
COFFEE2 = '''
from sklearn.model_selection import train_test_split

train, test = train_test_split(df, test_size=0.25, random_state=0)
off = (test["total_cup_points"] - train["total_cup_points"].mean()).abs().mean()
print(f"The same guess for every coffee: off by {off:.2f} points")
'''

m1 = {"title": "Get 3,000 ramen reviews", "goal": "By the end of this part you will have ramen.csv: over 3,000 instant noodles, each with its brand, its name, its country, its style and the stars it got.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the ramen reviews...")
df = pd.read_csv(url)
df.to_csv("raw_ramen.csv", index=False)
print(f"Saved {{len(df)}} reviews to raw_ramen.csv")
''',
      "The Ramen Rater has tasted and rated over 3,000 instant noodles since 2002, from 0 to 5 stars; the TidyTuesday project shared the list. variety is the name on the pack; style is Pack, Cup, Bowl, Tray or Box."),
    R("Download the reviews", "fetch_data.py", "Now the data is in your folder as raw_ramen.csv.", ex("fetch"), "raw_ramen.csv"),
    W("Look at the ramen", "look.py", "Before a model, you look: how many ramen, how the stars spread, which styles. Then keep only the rated ones.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`describe()` gives the count, the average, the spread and the quartiles of the stars. `dropna(subset=…)` drops the rows with no stars or no name.",
      blanks=blank(LOOK, ('print(df["stars"].describe().round(2))', 'print(df["stars"].___().round(2))')),
      think="Which method sums up a column: its count, mean, min and max?"),
    R("Look at the ramen", "look.py", "How good is the average instant noodle?", ex("look"), "ramen.csv",
      guess=("Out of 5 stars, what do you think the average ramen gets?", ["About 2", "About 3.7", "About 4.8"], 1, ex("look_guess", ""))),
]}

m2 = {"title": "Which country makes the best ramen?", "goal": "By the end of this part you will have ranked the countries by their average stars, in a table and a chart.", "steps": [
    W("Rank the countries", "countries.py", "Group the ramen by country and average their stars. Only countries with 50 or more ramen: an average of only 3 ramen is luck.",
      "Some lines in colour, with a word in place of the ___. The tab of countries.py shows no white dot.", COUNTRY,
      "`groupby(\"country\")[\"stars\"].agg([\"mean\", \"count\"])` makes one row per country, with its average and how many ramen. The next line keeps the countries with 50 or more, from worst to best.",
      blanks=blank(COUNTRY, ('by_country = df.groupby("country")["stars"].agg(["mean", "count"])', 'by_country = df.___("country")["stars"].agg(["mean", "count"])')),
      think="Which pandas method puts the rows in groups by a column's value?"),
    R("Rank the countries", "countries.py", "Read the table from the bottom: the best are last.", ex("countries"), "countries.png",
      look="Malaysia, Indonesia and Singapore have the longest bars, all above 4 stars. The UK has the shortest, just under 3.",
      guess=("Which country do you think has the best-rated ramen?", ["Japan", "Malaysia", "United States"], 1, ex("countries_guess", ""))),
    C("Rank the styles instead", "countries.py", "An experiment: is a cup worse than a pack? Group by style instead of country.",
      "The groupby line now groups by style. The tab shows no white dot.",
      'by_country = df.groupby("country")["stars"].agg(["mean", "count"])', 'by_country = df.groupby("style")["stars"].agg(["mean", "count"])'),
    R("Rank the styles", "countries.py", "Pack, cup, bowl or tray?", ex("styles"), "countries.png",
      guess=("Which style do you think gets the most stars?", ["Cup", "Pack", "Tray"], 1, ex("styles_guess", ""))),
]}

m3 = {"title": "The guess to beat", "goal": "By the end of this part you will have a baseline: how far off you are if you guess the same stars for every ramen.", "steps": [
    W("One guess for every ramen", "baseline.py", "Keep a quarter of the ramen back as a test. The simplest guess: the training ramen's average, for every one.",
      "Some lines in colour, with a word in place of the ___. The tab of baseline.py shows no white dot.", BASE,
      "`train_test_split(…, test_size=0.25)` keeps a quarter back. `(test[\"stars\"] - guess).abs().mean()` is the average distance from the guess: the error to beat.",
      blanks=blank(BASE, ('train, test = train_test_split(df, test_size=0.25, random_state=0)', 'train, test = ___(df, test_size=0.25, random_state=0)')),
      think="Which scikit-learn function splits the rows into a training part and a test part?"),
    R("Score the baseline", "baseline.py", "Any model must be closer than this.", ex("base"), "baseline.json",
      recall=("Why measure a baseline before any model?", ["It is required by scikit-learn", "Without it, you can't tell if a model's error is good", "It makes the model faster"], 1, "An error of 0.7 stars sounds good or bad only next to what a plain guess gets.")),
]}

m4 = {"title": "What's in a name?", "goal": "By the end of this part you will have taught a model to read the name on the pack, and found the words that win and lose stars.", "steps": [
    W("Predict the stars from the name", "words.py", "The name says a lot: chicken, spicy, curry, tom yum. Count the words in each name, and let a model learn how much each word is worth.",
      "Some lines in colour, with words in place of the ___. The tab of words.py shows no white dot.", WORDS,
      "`CountVectorizer(min_df=5)` makes one column per word used in at least 5 names, with how often it appears. `Ridge` is a straight-line model that learns one weight per word, kept small by alpha. `mean_absolute_error` is the average distance from the real stars.",
      blanks=blank(WORDS, ('train_x = words.fit_transform(train["text"])', 'train_x = words.___(train["text"])'), ('model.fit(train_x, train["stars"])', 'model.___(train_x, train["stars"])')),
      think="Which method learns the words and counts them in one go? And which method trains the model?", search="CountVectorizer fit_transform"),
    R("Score the names", "words.py", "Compare with the baseline.", ex("words"), "words.json",
      guess=("Guessing the average is off by 0.763 stars. From the name alone, how far off will the model be?", ["About 0.73: a little better", "About 0.2: much better", "Worse than the average"], 0, ex("words_guess", ""))),
    W("Find the words that matter", "words.py", "A Ridge model has one weight per word: read them.",
      "Some more lines in colour. The tab shows no white dot.", WEIGHTS,
      "`model.coef_` holds the weights, `get_feature_names_out()` the words in the same order. A weight of -0.5 means the word takes half a star off."),
    R("Read the words", "words.py", "Which flavours lose stars? Which win them?", ex("weights"), "words.json",
      guess=("Which do you think costs a ramen the most stars?", ["Spicy", "Mushroom", "Chicken"], 1, ex("weights_guess", ""))),
]}

m5 = {"title": "More than the name", "goal": "By the end of this part you will have added the brand, the country and the style to the words, and seen the error fall.", "steps": [
    C("Add brand, country and style", "words.py", "An experiment: put the brand, the country and the style in the text too, as extra words. Then the model can learn that a country or brand is worth stars.",
      "The text line now joins variety, brand, country and style. The tab shows no white dot.",
      'df["text"] = df["variety"]',
      'df["text"] = df["variety"] + " " + df["brand"].str.replace(" ", "_") + " from_" + df["country"].str.replace(" ", "_") + " style_" + df["style"].fillna("none")'),
    R("Score with more words", "words.py", "Compare with the name alone: 0.728.", ex("more"), "words.json",
      guess=("With the brand, country and style added, will the error fall?", ["Yes, to about 0.68", "No, it stays 0.728", "It gets worse"], 0, ex("more_guess", "")),
      recall=("Why replace the spaces in a brand or country with _?", ["Python needs it", "So 'Sun Noodle' or 'South Korea' stays one word for the CountVectorizer", "To make it shorter"], 1, "CountVectorizer cuts the text at spaces: without the _, South Korea would be two words, south and korea.")),
    C("Lower the bar for words", "words.py", "An experiment: let in words seen in only 2 names, not 5. More words: does it help or hurt?",
      "The CountVectorizer line now says min_df=2. The tab shows no white dot.",
      "words = CountVectorizer(min_df=5)", "words = CountVectorizer(min_df=2)"),
    R("Score with rare words", "words.py", "Compare with min_df=5.", ex("rare"), "words.json"),
    C("Back to 5", "words.py", "Back to words seen in at least 5 names.",
      "The CountVectorizer line says min_df=5 again. The tab shows no white dot.",
      "words = CountVectorizer(min_df=2)", "words = CountVectorizer(min_df=5)"),
    R("Score again", "words.py", "The model you keep.", ex("back"), "words.json"),
]}

m6 = {"title": "Rate your own ramen", "goal": "By the end of this part you will have asked the model about a ramen you make up, and about your favourite.", "steps": [
    W("Rate a ramen you make up", "words.py", "Describe a ramen the model never saw, the way the data does, and ask for its stars.",
      "Some more lines in colour. The tab shows no white dot.", MINE,
      "mine is a table with one row, with the same columns as the data. For now its text is the variety only: the next step builds it like the text line at the top."),
    C("Give your ramen the full text", "words.py", "Your ramen has a brand, a country and a style too: build its text as at the top.",
      "The mine text line now joins variety, brand, country and style. The tab shows no white dot.",
      'mine["text"] = mine["variety"]',
      'mine["text"] = mine["variety"] + " " + mine["brand"].str.replace(" ", "_") + " from_" + mine["country"].str.replace(" ", "_") + " style_" + mine["style"].fillna("none")'),
    R("Rate your ramen", "words.py", "How many stars for a spicy chicken cup noodle from Japan?", ex("mine"), "words.json"),
    C("Try a Malaysian curry", "words.py", "Your own experiment: change the ramen. Here, a curry laksa in a pack from Malaysia.",
      "The mine line now describes a curry laksa from Malaysia. The tab shows no white dot.",
      'mine = pd.DataFrame({"variety": ["Spicy Chicken Cup Noodle"], "brand": ["Nissin"], "country": ["Japan"], "style": ["Cup"]})',
      'mine = pd.DataFrame({"variety": ["Curry Laksa"], "brand": ["Prima Taste"], "country": ["Malaysia"], "style": ["Pack"]})'),
    R("Rate the laksa", "words.py", "More stars or fewer?", ex("mine2"), "words.json",
      guess=("How do you think the Malaysian curry laksa will do against the Japanese cup noodle?", ["More stars", "Fewer stars"], 0, ex("mine2_guess", ""))),
]}

m7 = {"title": "Great or not?", "goal": "By the end of this part you will have turned the question into yes or no, 4 stars or more, and scored a classifier on it.", "steps": [
    W("Is it great?", "great.py", "Shoppers don't care about 3.6 or 3.8: they want to know if it is great. Make it a yes or no, 4 stars or more, and classify.",
      "Some lines in colour, with a word in place of the ___. The tab of great.py shows no white dot.", GREAT,
      "`df[\"stars\"] >= 4` is True or False for each ramen: the new answer. `~` turns True into False, so `(~test['great']).mean()` is how often 'not great' is right. LogisticRegression is the yes-or-no model.",
      blanks=blank(GREAT, ('model = LogisticRegression(max_iter=1000)', 'model = ___(max_iter=1000)')),
      think="Which scikit-learn model answers yes or no?"),
    R("Score great or not", "great.py", "Compare with always saying not great.", ex("great"), "great.json",
      guess=("Always saying not great is right 56.2% of the time. How often will the model be right?", ["About 56%: no better", "About 70%", "About 95%"], 1, ex("great_guess", ""))),
    C("Raise the bar to 4.5 stars", "great.py", "An experiment: only 4.5 stars or more counts as great.",
      "The great line now says >= 4.5. The tab shows no white dot.",
      'df["great"] = df["stars"] >= 4', 'df["great"] = df["stars"] >= 4.5'),
    R("Score with a higher bar", "great.py", "Read both lines: what happened to the baseline?", ex("great45"), "great.json",
      recall=("The model's score went up with a higher bar. Did it get better?", ["Yes, much better", "Not really: always saying not great went up even more", "It got worse"], 1, "Fewer great ramen makes 'not great' an easier guess. Always compare with the baseline of the same question.")),
]}

m8 = {"title": "Do it again on new data: coffee", "goal": "By the end of this part you will have looked at 1,300 coffees with less help: which country grows the best, and the guess to beat.", "steps": [
    W("Load the coffee", "coffee.py", "New data: coffees scored out of 100 by trained tasters. Drop the one coffee with a score of 0, then rank the countries.",
      "Some lines in colour, with a word in place of the ___. The tab of coffee.py shows no white dot.", COFFEE1,
      "The Coffee Quality Institute's ratings, shared by TidyTuesday. total_cup_points is the taster's score. The ranking is the same groupby and agg as for the ramen.",
      blanks=blank(COFFEE1, ('by_country = df.groupby("country_of_origin")["total_cup_points"].agg(["mean", "count"])', 'by_country = df.groupby("country_of_origin")["total_cup_points"].___(["mean", "count"])')),
      think="Which method takes several summaries, like mean and count, at once?"),
    R("Rank the coffee countries", "coffee.py", "Which country grows the best-rated coffee?", ex("coffee"), "coffee.csv",
      guess=("Which country do you think has the best-rated coffee?", ["Brazil", "Ethiopia", "Mexico"], 1, ex("coffee_guess", ""))),
    W("The guess to beat", "coffee.py", "Your own baseline, as for the ramen: the same guess for every coffee.",
      "Some more lines in colour. The tab shows no white dot.", COFFEE2,
      "The same split and the same average guess as in baseline.py."),
    R("Score the coffee baseline", "coffee.py", "How far is a plain guess?", ex("coffee_base"), "coffee.csv",
      recall=("What did you do again on the coffee, with less help?", ["Trained a network", "Ranked groups by their average, and measured the guess any model must beat", "Nothing new"], 1, "Look, group, baseline: the first steps on any new data.")),
    C("Rank the kinds of plant", "coffee.py", "Your own experiment: coffee plants come in varieties, like Bourbon, Typica and Caturra. Group by variety instead of country.",
      "The groupby line now groups by variety. The tab shows no white dot.",
      'by_country = df.groupby("country_of_origin")["total_cup_points"].agg(["mean", "count"])', 'by_country = df.groupby("variety")["total_cup_points"].agg(["mean", "count"])'),
    R("Rank the varieties", "coffee.py", "Does the plant matter as much as the country?", ex("variety"), "coffee.csv"),
]}

course = {
    "idea": {
        "title": "Rate My Ramen",
        "pitch": "Find out which country makes the best instant noodles, teach a model to read the name on the pack, and ask it to rate a ramen you make up.",
        "whyItFits": "Everyone has eaten instant noodles. 3,000 real reviews show how a model turns words into numbers, which words win and lose stars, and how a yes-or-no question changes the score to beat.",
        "skillsTaught": ["Grouping and averaging", "Words as numbers", "Reading a model's weights", "Ridge regression", "Yes-or-no from a number", "Baselines for each question"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that rank the countries and styles of 3,000 ramen, beat the average guess from the name on the pack, find the words that win and lose stars, rate a ramen you make up, say great or not, and rank the world's coffee.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Rate My Ramen"},
            {"kind": "chart", "label": "Average stars by country"},
            {"kind": "table", "label": "Words that win and lose stars"},
            {"kind": "table", "label": "Your ramen's stars"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6, m7, m8],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
