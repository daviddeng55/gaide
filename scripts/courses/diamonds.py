# Builds src/core/courses/diamonds.json. Run: python3 build.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

URL = "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/diamonds.csv"
HOUSES = "https://raw.githubusercontent.com/ageron/handson-ml2/master/datasets/housing/housing.csv"
INPUTS = 'inputs = ["carat", "cut_n", "color_n", "clarity_n", "depth", "table"]'
SPLIT = 'train_x, test_x, train_y, test_y = train_test_split(df[inputs], df["price"], test_size=0.25, random_state=42)'

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_diamonds.csv")
print(df.shape)
print(df.head())
print(df["price"].describe().round(0))
print(df["cut"].value_counts())
no_size = ((df["x"] == 0) | (df["y"] == 0) | (df["z"] == 0)).sum()
print(f"Diamonds with a size of 0 mm: {no_size}")
df["cut"].value_counts().to_csv("cut_counts.csv")
'''
CLEAN = '''
import pandas as pd

df = pd.read_csv("raw_diamonds.csv")
df = df[(df["x"] > 0) & (df["y"] > 0) & (df["z"] > 0)]
cuts = ["Fair", "Good", "Very Good", "Premium", "Ideal"]
colors = ["J", "I", "H", "G", "F", "E", "D"]
clarities = ["I1", "SI2", "SI1", "VS2", "VS1", "VVS2", "VVS1", "IF"]
df["cut_n"] = df["cut"].map({name: i for i, name in enumerate(cuts)})
df["color_n"] = df["color"].map({name: i for i, name in enumerate(colors)})
df["clarity_n"] = df["clarity"].map({name: i for i, name in enumerate(clarities)})
print(f"{len(df)} diamonds left")
print(df[["cut", "cut_n", "color", "color_n", "clarity", "clarity_n"]].head())
df.to_csv("clean_diamonds.csv", index=False)
'''
SIZE = '''
import pandas as pd
import matplotlib.pyplot as plt

df = pd.read_csv("clean_diamonds.csv")
plt.scatter(df["carat"], df["price"], s=1, alpha=0.2)
plt.xlabel("carat (1 carat = 0.2 grams)")
plt.ylabel("price (dollars)")
plt.savefig("price_by_size.png")
'''
PARADOX = '''
import pandas as pd

df = pd.read_csv("clean_diamonds.csv")
by_cut = df.groupby("cut_n")[["price", "carat"]].mean().round(2)
by_cut.index = ["Fair", "Good", "Very Good", "Premium", "Ideal"]
print(by_cut)
by_cut.to_csv("by_cut.csv")
'''
SAME = '''
similar = df[(df["carat"] >= 0.9) & (df["carat"] <= 1.1)]
same_size = similar.groupby("cut_n")["price"].mean().round(0)
same_size.index = by_cut.index
print(f"Only the {len(similar)} diamonds of 0.9 to 1.1 carat:")
print(same_size)
same_size.to_csv("same_size.csv")
'''
BASE = f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error

df = pd.read_csv("clean_diamonds.csv")
{INPUTS}
{SPLIT}
middle = train_y.median()
error = mean_absolute_error(test_y, [middle] * len(test_y))
print(f"Guess {{middle:.0f}} dollars for every diamond: off by {{error:.0f}} dollars")
json.dump({{"baseline_mae": round(error)}}, open("baseline.json", "w"))
'''
LINE = f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error

df = pd.read_csv("clean_diamonds.csv")
inputs = ["carat"]
{SPLIT}
line = LinearRegression()
line.fit(train_x, train_y)
guesses = line.predict(test_x)
error = mean_absolute_error(test_y, guesses)
print(f"A line with {{len(inputs)}} inputs: off by {{error:.0f}} dollars")
print(f"Diamonds it prices below 0 dollars: {{(guesses < 0).sum()}}")
json.dump({{"line_mae": round(error)}}, open("line.json", "w"))
'''
BOOST = f'''
import json
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.model_selection import train_test_split
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error

df = pd.read_csv("clean_diamonds.csv")
{INPUTS}
{SPLIT}
boost = HistGradientBoostingRegressor(max_iter=100, random_state=0)
boost.fit(train_x, train_y)
guesses = boost.predict(test_x)
error = mean_absolute_error(test_y, guesses)
print(f"Gradient boosting: off by {{error:.0f}} dollars")
print(f"Diamonds it prices below 0 dollars: {{(guesses < 0).sum()}}")
json.dump({{"boost_mae": round(error)}}, open("boost.json", "w"))
'''
CHART = '''
plt.scatter(test_y, guesses, s=2, alpha=0.3)
plt.plot([0, 19000], [0, 19000], color="red")
plt.xlabel("real price (dollars)")
plt.ylabel("the model's price (dollars)")
plt.savefig("boost_vs_real.png")
'''
DEALS = '''
test = test_x.assign(price=test_y, model_price=guesses.round(0))
test["ratio"] = (test["price"] / test["model_price"]).round(2)
columns = ["carat", "cut_n", "color_n", "clarity_n", "price", "model_price", "ratio"]
print("Bargains: sold for much less than the model's price")
print(test.sort_values("ratio")[columns].head(3))
print("Rip-offs: sold for much more")
print(test.sort_values("ratio")[columns].tail(3))
test.sort_values("ratio").to_csv("deals.csv")
'''
QUOTE = f'''
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

df = pd.read_csv("clean_diamonds.csv")
{INPUTS}
boost = HistGradientBoostingRegressor(max_iter=100, random_state=0)
boost.fit(df[inputs], df["price"])
mine = {{
    "carat": 1.0,
    "cut_n": 4,
    "color_n": 3,
    "clarity_n": 4,
    "depth": 61.8,
    "table": 57.0,
}}
price = boost.predict(pd.DataFrame([mine])[inputs])[0]
print(f"The model's price for your diamond: {{price:.0f}} dollars")
with open("quote.txt", "w") as f:
    f.write(f"{{mine}}\\n{{price:.0f}}\\n")
'''
HOUSE1 = f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error

df = pd.read_csv("{HOUSES}")
df = df.dropna(subset=["total_bedrooms"])
df["rooms_per_home"] = df["total_rooms"] / df["households"]
print(f"{{len(df)}} neighbourhoods, middle house value {{df['median_house_value'].median():.0f}} dollars")
df.to_csv("clean_houses.csv", index=False)
'''
HOUSE2 = '''
inputs = ["median_income", "housing_median_age", "rooms_per_home", "latitude", "longitude"]
train_x, test_x, train_y, test_y = train_test_split(df[inputs], df["median_house_value"], test_size=0.25, random_state=42)
baseline = mean_absolute_error(test_y, [train_y.median()] * len(test_y))
boost = HistGradientBoostingRegressor(max_iter=100, random_state=0)
boost.fit(train_x, train_y)
error = mean_absolute_error(test_y, boost.predict(test_x))
print(f"Baseline: off by {baseline:.0f} dollars. Gradient boosting: off by {error:.0f} dollars")
json.dump({"houses_mae": round(error)}, open("houses.json", "w"))
'''

m1 = {"title": "Get the diamonds", "goal": "By the end of this part you will have clean_diamonds.csv: 53,920 real diamonds with their price, and their grades turned into numbers in the right order.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the diamonds...")
df = pd.read_csv(url)
df.to_csv("raw_diamonds.csv", index=False)
print(f"Saved {{len(df)}} diamonds to raw_diamonds.csv")
''',
      "Almost 54,000 diamonds and their prices, a classic dataset kept by the makers of the ggplot2 and seaborn chart tools. carat is the weight (1 carat = 0.2 grams). cut, color and clarity are quality grades in words. x, y and z are the size in millimetres."),
    R("Download the diamonds", "fetch_data.py", "Now the data is in your folder as raw_diamonds.csv.", ex("fetch"), "raw_diamonds.csv"),
    W("Look at the diamonds", "look.py", "Before a model, you look: the prices, the grades, and anything that can't be true.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`describe()` gives the cheapest, the dearest and the middle price. `value_counts()` counts each cut. The `|` means or: a diamond with any size of 0 mm is counted.",
      blanks=blank(LOOK, ('print(df["cut"].value_counts())', 'print(df["cut"].___())')),
      think="Which method counts how many times each word is in a column?"),
    R("Look at the diamonds", "look.py", "Read the prices, then the last line.", ex("look"), "cut_counts.csv",
      guess=("A diamond can't have a size of 0 mm. Will any of the 53,940 have one?", ["None", "About 20", "About 5,000"], 1, ex("look_guess", ""))),
    W("Clean the diamonds, and turn grades into numbers", "clean.py", "The impossible sizes go. Then each grade becomes a number in its own order: Fair 0 up to Ideal 4. A model can use an order, not a word.",
      "Some lines in colour, with a word in place of the ___. The tab of clean.py shows no white dot.", CLEAN,
      "Each list goes from worst to best. `enumerate` numbers them 0, 1, 2… and `{name: i …}` makes a dictionary from each name to its number. `map` uses it to swap each word for its number. Colour D is the best (no colour), J the worst; clarity IF is flawless.",
      blanks=blank(CLEAN, ('df["cut_n"] = df["cut"].map({name: i for i, name in enumerate(cuts)})', 'df["cut_n"] = df["cut"].___({name: i for i, name in enumerate(cuts)})')),
      think="Which pandas method swaps each value of a column using a dictionary?", search="pandas map dictionary"),
    R("Clean the diamonds", "clean.py", "Check the first rows: does each grade have its number?", ex("clean"), "clean_diamonds.csv",
      recall=("Why turn Fair, Good, Very Good, Premium, Ideal into 0 to 4, and not into 5 columns of 0 and 1?", ["Numbers are shorter", "The grades have an order, and 0 to 4 keeps it: better is bigger", "Models can't read 0 and 1"], 1, "Grades with an order can be one column of numbers in that order. Words with no order, like a season, get one 0-or-1 column each.")),
]}

m2 = {"title": "Size, and a price puzzle", "goal": "By the end of this part you will have seen how price grows with size, and solved a puzzle: the best cut has the lowest average price.", "steps": [
    W("Draw price against size", "size.py", "One picture shows how much size matters, and that price doesn't grow in a straight line.",
      "Some lines in colour. The tab of size.py shows no white dot.", SIZE,
      "One dot per diamond: tiny (`s=1`) and see-through (`alpha=0.2`), as there are 53,920 of them."),
    R("Draw the picture", "size.py", "Look at the shape of the cloud.", ex("size"), "price_by_size.png",
      look="Price climbs faster and faster with size: a curve, not a line. Dots also pile up at round sizes like 1.0, 1.5 and 2.0 carats, which buyers like."),
    W("Average price by cut", "paradox.py", "Ideal is the best cut. So Ideal diamonds should cost the most on average. Check.",
      "Some lines in colour. The tab of paradox.py shows no white dot.", PARADOX,
      "`groupby(\"cut_n\")` groups by the cut's number, so the rows come out in order from Fair to Ideal. `[[\"price\", \"carat\"]].mean()` is each cut's average price and average size. The index line gives the rows their names back."),
    R("Average the price by cut", "paradox.py", "Read the price column, then the carat column.", ex("paradox"), "by_cut.csv",
      guess=("Which cut do you think has the highest average price?", ["Ideal, the best cut", "Fair, the worst cut"], 1, ex("paradox_guess", ""))),
    W("Compare diamonds of the same size", "paradox.py", "If size hides the cut's effect, compare like with like: only diamonds of about 1 carat.",
      "Some more lines in colour. The tab shows no white dot.", SAME,
      "`similar` keeps the diamonds from 0.9 to 1.1 carat. Then the same average by cut, on those only."),
    R("Compare at the same size", "paradox.py", "Read the new table at the end.", ex("same"), "same_size.csv",
      guess=("Among diamonds of about 1 carat only, which cut costs the most on average?", ["Fair", "Premium or Ideal"], 1, ex("same_guess", "")),
      recall=("Fair diamonds cost more on average than Ideal ones. Why?", ["Fair is a better cut", "Fair diamonds are bigger on average, and size matters most; at the same size, the better cut costs more", "The data is wrong"], 1, "A hidden cause, size, was behind the average. Compare like with like before you trust a difference.")),
]}

m3 = {"title": "A baseline to beat", "goal": "By the end of this part you will know the error of a guess with no model: the middle price for every diamond, about 2,800 dollars off.", "steps": [
    W("Guess the middle price for every diamond", "baseline.py", "A price model is judged by how far off it is in dollars. The simplest guess gives every diamond the middle price of the training diamonds.",
      "Some lines in colour, with a word in place of the ___. The tab of baseline.py shows no white dot.", BASE,
      "`median()` is the middle price: half the diamonds cost less. `mean_absolute_error` is the average distance between the guesses and the real prices, in dollars.",
      blanks=blank(BASE, ('middle = train_y.median()', 'middle = train_y.___()')),
      think="Which pandas method gives the middle value, with half below and half above?", search="mean_absolute_error"),
    R("Score the baseline", "baseline.py", "Every model after this must be closer.", ex("base"), "baseline.json",
      guess=("Guess the middle price for every diamond. How far off on average?", ["About 300 dollars", "About 2,800 dollars", "About 10,000 dollars"], 1, ex("base_guess", ""))),
]}

m4 = {"title": "A straight line, and where it breaks", "goal": "By the end of this part you will have priced diamonds with a straight line, from size and then from everything, and caught it giving prices below zero.", "steps": [
    W("Price diamonds with a line", "line.py", "Bigger diamonds cost more. A straight line through price against size is the first model to try.",
      "Some lines in colour, with words in place of the ___. The tab of line.py shows no white dot.", LINE,
      "`LinearRegression` finds the straight line closest to the training diamonds. The last print counts the diamonds whose price from the line is below 0 dollars.",
      blanks=blank(LINE, ('line.fit(train_x, train_y)', 'line.___(train_x, train_y)'), ('guesses = line.predict(test_x)', 'guesses = line.___(test_x)')),
      think="The two methods every scikit-learn model has: one learns from the training diamonds, one gives prices for new ones.", search="LinearRegression"),
    R("Price them by size", "line.py", "Compare with the baseline, then read the last line.", ex("line1"), "line.json",
      guess=("A straight line on size alone. How far off now, against about 2,800 dollars for the baseline?", ["About 2,500 dollars", "About 1,000 dollars", "About 100 dollars"], 1, ex("line1_guess", ""))),
    C("Give the line every input", "line.py", "An experiment: size, the three grades, and the shape (depth and table).",
      "The inputs line now has 6 names. The tab shows no white dot.",
      'inputs = ["carat"]', 'inputs = ["carat", "cut_n", "color_n", "clarity_n", "depth", "table"]'),
    R("Price them with everything", "line.py", "Read both lines of output.", ex("line6"), "line.json",
      guess=("With every input, the line is closer on average. Will it still give some diamonds a price below 0 dollars?", ["No: more inputs fixed that", "Yes: over a thousand of them"], 1, ex("line6_guess", "")),
      recall=("Why does a straight line give small diamonds a price below zero?", ["A bug in scikit-learn", "Price grows in a curve; a straight line through the big ones goes below 0 for the smallest", "Small diamonds are free"], 1, "A line can only be straight. Where the real shape bends, it misses, and here it misses below zero.")),
]}

m5 = {"title": "Gradient boosting", "goal": "By the end of this part you will have trained gradient boosting, the kind of model that wins most contests on tables, and brought the error down to about 280 dollars.", "steps": [
    W("Train gradient boosting", "boost.py", "Gradient boosting trains small trees one after another, each one fixing what the trees before it still get wrong. It can follow curves that a line can't.",
      "Some lines in colour, with words in place of the ___. The tab of boost.py shows no white dot.", BOOST,
      "`HistGradientBoostingRegressor` is scikit-learn's fast gradient boosting for numbers. `max_iter=100` is how many trees it adds, one after another.",
      blanks=blank(BOOST, ('boost.fit(train_x, train_y)', 'boost.___(train_x, train_y)'), ('error = mean_absolute_error(test_y, guesses)', 'error = ___(test_y, guesses)')),
      think="Which method trains? And which function measures the average error in dollars?", search="HistGradientBoostingRegressor"),
    R("Train it", "boost.py", "Compare with the line's error.", ex("boost"), "boost.json",
      guess=("The line with every input was about 840 dollars off. How far off will gradient boosting be?", ["About 800 dollars", "About 280 dollars", "0 dollars"], 1, ex("boost_guess", ""))),
    W("Draw its prices against the real ones", "boost.py", "On the red line, the model's price is the real price. The closer the dots to it, the better.",
      "Some more lines in colour. The tab shows no white dot.", CHART,
      "x is the real price, y the model's. The red line is where they are equal."),
    R("Draw the picture", "boost.py", "Where do the dots spread out most?", ex("chart"), "boost_vs_real.png",
      look="A tight band along the red line for cheap diamonds, spreading out for expensive ones: a few hundred dollars off on a 10,000-dollar diamond is a small part of its price."),
    C("Add more trees", "boost.py", "An experiment: 500 trees instead of 100.",
      "The boost line now says max_iter=500. The tab shows no white dot.",
      "boost = HistGradientBoostingRegressor(max_iter=100, random_state=0)", "boost = HistGradientBoostingRegressor(max_iter=500, random_state=0)"),
    R("Train with 500 trees", "boost.py", "Compare the error with 100 trees.", ex("boost500"), "boost_vs_real.png"),
]}

m6 = {"title": "Find the bargains and the rip-offs", "goal": "By the end of this part you will have used the model as a price checker: test diamonds that sold for much less, or much more, than the model's price.", "steps": [
    W("Compare each price with the model's", "boost.py", "A good model gives a fair price. A real price far below it is a bargain, far above it a rip-off, or a flaw the data doesn't show.",
      "Some more lines in colour. The tab shows no white dot.", DEALS,
      "`assign` adds the real price and the model's price as columns. ratio is real over model: 0.5 is half the model's price. The smallest ratios are bargains, the biggest rip-offs."),
    R("Find the deals", "boost.py", "Read the two tables at the end.", ex("deals"), "deals.csv",
      guess=("The model's price is about 280 dollars off on average. Will some diamonds sell for half, or double, its price?", ["No: about 280 dollars off is the most", "Yes: an average hides a few big misses"], 1, ex("deals_guess", ""))),
]}

m7 = {"title": "Price your own diamond", "goal": "By the end of this part you will have a price for any diamond you describe, and seen how fast the price grows with size.", "steps": [
    W("Describe a diamond", "quote.py", "The model learns from every diamond now, then prices one you describe: 1 carat, Ideal cut, colour G, clarity VS1.",
      "Some lines in colour. The tab of quote.py shows no white dot.", QUOTE,
      "`mine` is one diamond as a dictionary, with grades as numbers: cut_n 4 is Ideal, color_n 3 is G, clarity_n 4 is VS1. depth and table are its shape, in percent. `pd.DataFrame([mine])[inputs]` makes it a one-row table, in the model's order."),
    R("Get your price", "quote.py", "A 1-carat Ideal diamond.", ex("quote1"), "quote.txt"),
    C("Make it twice as heavy", "quote.py", "An experiment: the same diamond, 2 carats.",
      "The carat line now says 2.0. The tab shows no white dot.", '"carat": 1.0,', '"carat": 2.0,'),
    R("Price the 2-carat diamond", "quote.py", "Compare with the 1-carat price.", ex("quote2"), "quote.txt",
      guess=("Twice the weight. What happens to the price?", ["It doubles", "It goes up more than 2 times", "It stays about the same"], 1, ex("quote2_guess", ""))),
]}

m8 = {"title": "Do it again on new data: house prices", "goal": "By the end of this part you will have used the ideas of this course on California house prices, with less help: a baseline, gradient boosting, and one input you make yourself.", "steps": [
    W("Load the houses", "houses.py", "New data: 20,640 neighbourhoods of California in 1990, with the middle house value of each.",
      "Some lines in colour, with words in place of the ___. The tab of houses.py shows no white dot.", HOUSE1,
      "The data is from the 1990 US census, shared by the book Hands-On Machine Learning. total_rooms is for the whole neighbourhood, so rooms per home divides it by the households.",
      blanks=blank(HOUSE1, ('df = df.dropna(subset=["total_bedrooms"])', 'df = df.___(subset=["total_bedrooms"])'), ('df["rooms_per_home"] = df["total_rooms"] / df["households"]', 'df["rooms_per_home"] = df["total_rooms"] / df["___"]')),
      think="Which method drops rows with a gap? And what do you divide a neighbourhood's rooms by to get the rooms of one home?"),
    R("Load the houses", "houses.py", "What is the middle house value?", ex("houses_load"), "clean_houses.csv"),
    W("Baseline and gradient boosting", "houses.py", "The same two steps as for diamonds: the middle value for every place, then gradient boosting.",
      "Some more lines in colour, with words in place of the ___. The tab shows no white dot.", HOUSE2,
      "Latitude and longitude are where the neighbourhood is: gradient boosting can learn that the coast costs more.",
      blanks=blank(HOUSE2, ('baseline = mean_absolute_error(test_y, [train_y.median()] * len(test_y))', 'baseline = mean_absolute_error(test_y, [train_y.___()] * len(test_y))'), ('boost.fit(train_x, train_y)', 'boost.___(train_x, train_y)')),
      think="The baseline guesses the middle value. Which method gives it? And which method trains?"),
    R("Price the houses", "houses.py", "Compare the two errors.", ex("houses"), "houses.json",
      guess=("Gradient boosting on income, age, rooms and place. How much smaller than the baseline's error?", ["About the same", "About a third of it", "Ten times smaller"], 1, ex("houses_guess", "")),
      recall=("What did you do again on the houses, with less help?", ["Only the line", "Clean, make an input, baseline, gradient boosting, and compare the errors", "Nothing new"], 1, "The same ideas on new data, on your own: that is how you know you have them.")),
    C("Leave out where the houses are", "houses.py", "Your own experiment: does the place matter? Take latitude and longitude out.",
      "The inputs line now has 3 names. The tab shows no white dot.",
      'inputs = ["median_income", "housing_median_age", "rooms_per_home", "latitude", "longitude"]', 'inputs = ["median_income", "housing_median_age", "rooms_per_home"]'),
    R("Price the houses without the map", "houses.py", "Compare the error with the run before.", ex("houses3"), "houses.json"),
]}

course = {
    "idea": {
        "title": "Is This Diamond a Rip-off?",
        "pitch": "Price 53,920 real diamonds from their size and grades, solve a price puzzle, catch a straight line pricing diamonds below zero, then train gradient boosting and use it to find bargains and rip-offs.",
        "whyItFits": "Price is a number, so errors are in dollars you can feel. The data hides a puzzle (the best cut is cheapest on average), a line breaks in a way you can see, and gradient boosting, the model behind most wins on tables, does far better.",
        "skillsTaught": ["Grades with an order", "Hidden causes in averages", "Errors in dollars", "Where a straight line breaks", "Gradient boosting", "Using a model to find outliers"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that clean 53,920 diamonds and price them, from a baseline 2,790 dollars off to gradient boosting 282 dollars off, a solved price puzzle, a list of bargains and rip-offs, your own diamond's price, and California house prices.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Is This Diamond a Rip-off?"},
            {"kind": "chart", "label": "Price against size"},
            {"kind": "table", "label": "The cut puzzle"},
            {"kind": "chart", "label": "Model price against real price"},
            {"kind": "table", "label": "Bargains and rip-offs"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6, m7, m8],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
