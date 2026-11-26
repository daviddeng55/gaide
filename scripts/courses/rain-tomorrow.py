# Builds src/core/courses/rain-tomorrow.json. Run: python3 build.py <out.json> [expects.json]
import json, sys

URL = "https://raw.githubusercontent.com/vega/vega-datasets/main/data/seattle-weather.csv"
APPLE = "https://raw.githubusercontent.com/plotly/datasets/master/finance-charts-apple.csv"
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
    for old, new in pairs:
        assert old in code, old
        code = code.replace(old, new, 1)
    return code

LOOK = '''
import pandas as pd

df = pd.read_csv("raw_weather.csv")
print(df.shape)
print(df.head())
print(df.dtypes)
print(df["weather"].value_counts())
rainy = (df["precipitation"] > 0).mean() * 100
print(f"Days with some rain: {rainy:.1f}%")
df["weather"].value_counts().to_csv("weather_counts.csv")
'''
CLEAN = '''
import pandas as pd

df = pd.read_csv("raw_weather.csv")
df["date"] = pd.to_datetime(df["date"])
df["month"] = df["date"].dt.month
df["rain"] = (df["precipitation"] > 0).astype(int)
print(df[["date", "month", "precipitation", "rain"]].head())
print(f"From {df['date'].min().date()} to {df['date'].max().date()}")
df.to_csv("clean_weather.csv", index=False)
'''
MONTHS = '''
import pandas as pd
import matplotlib.pyplot as plt

df = pd.read_csv("clean_weather.csv")
by_month = df.groupby("month")["rain"].mean() * 100
print(by_month.round(0))
by_month.plot.bar(title="Days with rain, by month (%)")
plt.savefig("rain_by_month.png")
'''
TEMPS = '''
plt.figure()
plt.plot(pd.to_datetime(df["date"]), df["temp_max"], linewidth=0.7)
plt.title("Highest temperature each day (°C)")
plt.xticks(rotation=30)
plt.savefig("temperatures.png")
'''
DAYS = '''
import pandas as pd

df = pd.read_csv("clean_weather.csv")
df["rain_tomorrow"] = df["rain"].shift(-1)
df["rain_yesterday"] = df["rain"].shift(1)
print(df[["date", "rain_yesterday", "rain", "rain_tomorrow"]].head(4))
df = df.dropna()
print(f"{len(df)} days with a yesterday and a tomorrow")
df.to_csv("days.csv", index=False)
'''
SPLIT = '''
import json
import pandas as pd

df = pd.read_csv("days.csv")
train = df[df["date"] < "2015-01-01"]
test = df[df["date"] >= "2015-01-01"]
print(f"Learn from {len(train)} days (2012 to 2014), test on {len(test)} days (2015)")
'''
BASES = '''
never = (test["rain_tomorrow"] == 0).mean() * 100
same = (test["rain_tomorrow"] == test["rain"]).mean() * 100
print(f"Never rain: {never:.1f}% right")
print(f"Tomorrow is like today: {same:.1f}% right")
json.dump({"baseline_accuracy": round(same, 1)}, open("baseline.json", "w"))
'''
MODEL = '''
import json
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score

df = pd.read_csv("days.csv")
train = df[df["date"] < "2015-01-01"]
test = df[df["date"] >= "2015-01-01"]
inputs = ["precipitation", "temp_max", "temp_min", "wind"]
model = LogisticRegression(max_iter=1000)
model.fit(train[inputs], train["rain_tomorrow"])
right = accuracy_score(test["rain_tomorrow"], model.predict(test[inputs])) * 100
print(f"{len(inputs)} inputs: {right:.1f}% right")
json.dump({"model_accuracy": round(right, 1)}, open("model.json", "w"))
'''
FOREST = '''
import json
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score

df = pd.read_csv("days.csv")
train = df[df["date"] < "2015-01-01"]
test = df[df["date"] >= "2015-01-01"]
inputs = ["precipitation", "temp_max", "temp_min", "wind", "month", "rain", "rain_yesterday"]
forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=10, random_state=0)
forest.fit(train[inputs], train["rain_tomorrow"])
train_right = accuracy_score(train["rain_tomorrow"], forest.predict(train[inputs])) * 100
test_right = accuracy_score(test["rain_tomorrow"], forest.predict(test[inputs])) * 100
print(f"Forest: {train_right:.1f}% on 2012 to 2014, {test_right:.1f}% on 2015")
print(pd.Series(forest.feature_importances_, index=inputs).sort_values(ascending=False).round(2))
json.dump({"forest_accuracy": round(test_right, 1)}, open("forest.json", "w"))
'''
LEAK = '''
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score

df = pd.read_csv("days.csv")
df["precipitation_tomorrow"] = df["precipitation"].shift(-1)
df = df.dropna()
train = df[df["date"] < "2015-01-01"]
test = df[df["date"] >= "2015-01-01"]
inputs = ["precipitation", "temp_max", "temp_min", "wind", "precipitation_tomorrow"]
model = LogisticRegression(max_iter=1000)
model.fit(train[inputs], train["rain_tomorrow"])
right = accuracy_score(test["rain_tomorrow"], model.predict(test[inputs])) * 100
print(f"With {len(inputs)} inputs: {right:.1f}% right")
pd.Series({"right": right}).to_csv("leak.csv")
'''
STOCK1 = f'''
import json
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score

df = pd.read_csv("{APPLE}")
df["change"] = df["AAPL.Close"].pct_change() * 100
df["change_yesterday"] = df["change"].shift(1)
df["up_tomorrow"] = (df["AAPL.Close"].shift(-1) > df["AAPL.Close"]).astype(int)
df = df.dropna(subset=["change", "change_yesterday"]).iloc[:-1]
print(f"{{len(df)}} trading days, up the next day {{df['up_tomorrow'].mean() * 100:.1f}}% of the time")
plt.plot(pd.to_datetime(df["Date"]), df["AAPL.Close"])
plt.title("Apple's share price at the close (dollars)")
plt.xticks(rotation=30)
plt.savefig("apple.png")
'''
STOCK2 = '''
cut = int(len(df) * 0.75)
train = df.iloc[:cut]
test = df.iloc[cut:]
always_up = test["up_tomorrow"].mean() * 100
inputs = ["change", "change_yesterday", "AAPL.Volume"]
forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=10, random_state=0)
forest.fit(train[inputs], train["up_tomorrow"])
train_right = accuracy_score(train["up_tomorrow"], forest.predict(train[inputs])) * 100
test_right = accuracy_score(test["up_tomorrow"], forest.predict(test[inputs])) * 100
print(f"Always say up: {always_up:.1f}% right")
print(f"Forest: {train_right:.1f}% on the days it learned from, {test_right:.1f}% on new days")
json.dump({"stock_accuracy": round(test_right, 1)}, open("stock.json", "w"))
'''

m1 = {"title": "Get the weather", "goal": "By the end of this part you will have clean_weather.csv: every day in Seattle from 2012 to 2015, with a real date, its month, and whether it rained.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the weather...")
df = pd.read_csv(url)
df.to_csv("raw_weather.csv", index=False)
print(f"Saved {{len(df)}} days to raw_weather.csv")
''',
      "Four years of daily weather in Seattle, from the US weather service, shared by the Vega project. Each row is one day: rain in millimetres (precipitation), the highest and lowest temperature in °C, the wind in metres per second, and a word for the day's weather."),
    R("Download the weather", "fetch_data.py", "Now the data is in your folder as raw_weather.csv.", ex("fetch"), "raw_weather.csv"),
    W("Look at the weather", "look.py", "Before a model, you look: what each column holds, which are words, and how often it rains.",
      "Eleven lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`dtypes` shows that date is an object: text, not a date. `(df[\"precipitation\"] > 0)` is True on days with any rain, and its mean is the share of rainy days.",
      blanks=blank(LOOK, ('print(df.dtypes)', 'print(df.___)')),
      think="Which attribute says the type of each column: numbers or text?", search="pandas dtypes"),
    R("Look at the weather", "look.py", "Seattle is known for rain. Read the last line.", ex("look"), "weather_counts.csv",
      guess=("Seattle is famous for rain. On what share of days does it rain at least a little?", ["About 80%", "About 43%", "About 15%"], 1, ex("look_guess", ""))),
    W("Turn the dates into dates", "clean.py", "A model can't read \"2012-01-01\". As a real date, you can take the month out of it, and compare dates to split by time.",
      "Ten lines in colour, with a word in place of the ___. The tab of clean.py shows no white dot.", CLEAN,
      "`pd.to_datetime` turns text into dates. `.dt.month` takes out the month, 1 to 12. rain is 1 on a day with any rain, else 0: it is what you will predict.",
      blanks=blank(CLEAN, ('df["date"] = pd.to_datetime(df["date"])', 'df["date"] = pd.___(df["date"])')),
      think="Which pandas function turns text like \"2012-01-01\" into a date?", search="pandas to_datetime"),
    R("Clean the weather", "clean.py", "Every later script reads clean_weather.csv.", ex("clean"), "clean_weather.csv"),
]}

m2 = {"title": "Look at time", "goal": "By the end of this part you will have two pictures: rain by month, and temperature day by day. You will have seen that the weather follows the seasons.", "steps": [
    W("Count rainy days by month", "months.py", "Time data has patterns over the year. A picture of rain by month shows them at once.",
      "Nine lines in colour. The tab of months.py shows no white dot.", MONTHS,
      "`groupby(\"month\")[\"rain\"].mean()` is the share of rainy days in each month, times 100 for a percent. `plot.bar` draws one bar per month."),
    R("Draw rain by month", "months.py", "Look at the bars: when is Seattle wet, and when dry?", ex("months"), "rain_by_month.png",
      look="Tall bars from October to March, short ones in July and August. Seattle's summer is dry.",
      guess=("Which do you think is Seattle's driest month?", ["January", "July", "October"], 1, ex("months_guess", ""))),
    W("Draw the temperature, day by day", "months.py", "A line over time shows the seasons coming back every year.",
      "Four more lines in colour. The tab shows no white dot.", TEMPS,
      "`plt.figure()` starts a new picture, so the bars aren't drawn on it. `pd.to_datetime` turns the dates back into dates for the x axis: the CSV keeps them as text."),
    R("Draw the temperatures", "months.py", "Look for the pattern.", ex("temps"), "temperatures.png",
      look="Four waves: high in summer, low in winter, once a year, from 2012 to 2015."),
]}

m3 = {"title": "Tomorrow as the answer", "goal": "By the end of this part you will have, on each day's row, whether it rained the day before and the day after: the answer a forecast must give.", "steps": [
    W("Move the rain up and down a day", "days.py", "A forecast uses today to predict tomorrow. So each row needs tomorrow's answer next to today's data. shift moves a column up or down.",
      "Ten lines in colour, with numbers in place of the ___. The tab of days.py shows no white dot.", DAYS,
      "`shift(-1)` moves the column up one row: each day gets the next day's rain. `shift(1)` moves it down: each day gets the day before's. The first day has no yesterday and the last no tomorrow, so `dropna()` drops them.",
      blanks=blank(DAYS, ('df["rain_tomorrow"] = df["rain"].shift(-1)', 'df["rain_tomorrow"] = df["rain"].shift(___)'), ('df["rain_yesterday"] = df["rain"].shift(1)', 'df["rain_yesterday"] = df["rain"].shift(___)')),
      think="shift(1) moves a column down, so each row gets the row above's value: yesterday's. Which number moves it up, so each row gets tomorrow's?", search="pandas shift"),
    R("Line up yesterday, today and tomorrow", "days.py", "Read the first rows: does each rain_tomorrow match the next row's rain?", ex("days"), "days.csv",
      guess=("On 2012-01-01, rain_tomorrow is the rain of which day?", ["2012-01-01", "2012-01-02", "2011-12-31"], 1, ex("days_guess", "")),
      recall=("Why move the rain up a row with shift(-1)?", ["To delete a day", "So each day's row holds tomorrow's answer, next to today's data", "To make the data smaller"], 1, "A model learns from rows. To learn a forecast, each row needs today's inputs and tomorrow's answer.")),
]}

m4 = {"title": "Two baselines", "goal": "By the end of this part you will know the two scores to beat: never rain, 60.4%, and tomorrow is like today, 70.3%. The second one is hard to beat.", "steps": [
    W("Split by date", "baselines.py", "You can't learn from the future. So the model learns from 2012 to 2014, and it is tested on 2015, as a real forecast would be.",
      "Eight lines in colour, with a date in place of the ___. The tab of baselines.py shows no white dot.", SPLIT,
      "The dates in the CSV are text like \"2014-12-31\", and text in this form sorts like dates, so `<` and `>=` compare them. train is every day before 2015, test every day in 2015.",
      blanks=blank(SPLIT, ('train = df[df["date"] < "2015-01-01"]', 'train = df[df["date"] < "___"]')),
      think="The test is the whole of 2015. Training must stop the day before it starts. Which date starts the test?"),
    W("Score two baselines", "baselines.py", "The simplest forecast says no rain. A smarter one says tomorrow will be like today. Every forecaster must beat both.",
      "Five more lines in colour. The tab shows no white dot.", BASES,
      "never is how often 'no rain' is right. same compares tomorrow's rain with today's: when it rained today, it says rain."),
    R("Score the baselines", "baselines.py", "Read both lines.", ex("bases"), "baseline.json",
      guess=("'Tomorrow is like today', with no model at all. How often is it right in 2015?", ["About 50%", "About 70%", "About 95%"], 1, ex("bases_guess", "")),
      recall=("Why is 'tomorrow is like today' a good baseline for weather?", ["It is always right", "Weather comes in spells: a wet day is often followed by another", "It is the easiest code"], 1, "Rainy days come in runs. A forecast that ignores that has to beat 70.3% to be worth anything.")),
]}

m5 = {"title": "A first forecast", "goal": "By the end of this part you will have a model that forecasts tomorrow's rain from today's weather, and you will have seen that more inputs can make it worse.", "steps": [
    W("Forecast with four inputs", "model.py", "Logistic regression weighs up today's rain, temperatures and wind, and gives a chance of rain tomorrow.",
      "Fifteen lines in colour, with words in place of the ___. The tab of model.py shows no white dot.", MODEL,
      "The same split by date. `LogisticRegression` is a model for a yes-or-no answer: rain tomorrow or not. `max_iter=1000` gives it enough tries to settle.",
      blanks=blank(MODEL, ('model.fit(train[inputs], train["rain_tomorrow"])', 'model.___(train[inputs], train["___"])')),
      think="Which method learns? And which column is the answer it learns to give?", search="LogisticRegression"),
    R("Make your first forecast", "model.py", "Compare with 'tomorrow is like today': 70.3%.", ex("model"), "model.json",
      guess=("Can a model with today's rain, temperatures and wind beat 'tomorrow is like today' (70.3%)?", ["Yes, by a lot: about 90%", "Yes, a little: about 72%", "No: about 65%"], 1, ex("model_guess", ""))),
    C("Add three more inputs", "model.py", "An experiment: the month, today's rain as 0 or 1, and yesterday's rain. More facts should help. Do they?",
      "The inputs line now has 7 names. The tab shows no white dot.",
      'inputs = ["precipitation", "temp_max", "temp_min", "wind"]', 'inputs = ["precipitation", "temp_max", "temp_min", "wind", "month", "rain", "rain_yesterday"]'),
    R("Forecast with seven inputs", "model.py", "Compare with four inputs.", ex("model7"), "model.json",
      guess=("Seven inputs instead of four. What happens to the score in 2015?", ["It goes up", "It goes down a little", "It stays exactly the same"], 1, ex("model7_guess", ""))),
    C("Go back to four inputs", "model.py", "The extra inputs didn't help, so keep the simpler model: fewer inputs, less to go wrong.",
      "The inputs line has 4 names again. The tab shows no white dot.",
      'inputs = ["precipitation", "temp_max", "temp_min", "wind", "month", "rain", "rain_yesterday"]', 'inputs = ["precipitation", "temp_max", "temp_min", "wind"]'),
    R("Run the four-input forecast again", "model.py", "Your best honest forecast so far, saved again in model.json.", ex("model4"), "model.json"),
]}

m6 = {"title": "A forest, and what it looks at", "goal": "By the end of this part you will have a forest of 200 trees that forecasts rain, seen what it leans on, and seen it learn the past by heart when it may.", "steps": [
    W("Grow a forest", "forest.py", "A forest can find patterns a straight weighing-up can't, like 'rain after a dry spell in autumn'.",
      "Eighteen lines in colour, with a word in place of the ___. The tab of forest.py shows no white dot.", FOREST,
      "200 trees vote. `min_samples_leaf=10` stops a tree from making a rule for fewer than 10 days. `feature_importances_` says how much each input helped, adding up to 1.",
      blanks=blank(FOREST, ('print(pd.Series(forest.feature_importances_, index=inputs).sort_values(ascending=False).round(2))', 'print(pd.Series(forest.___, index=inputs).sort_values(ascending=False).round(2))')),
      think="Which attribute of a fitted forest says how much each input helped? It ends with an underscore."),
    R("Run the forest", "forest.py", "Read the two scores, then the list.", ex("forest"), "forest.json",
      guess=("Which input do you think the forest leans on most to forecast tomorrow's rain?", ["Today's rain in millimetres", "The month", "Yesterday's rain"], 0, ex("forest_guess", ""))),
    C("Let the trees learn the past by heart", "forest.py", "An experiment: min_samples_leaf=1 lets each tree make a rule for a single day.",
      "The forest line now says min_samples_leaf=1. The tab shows no white dot.",
      "forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=10, random_state=0)", "forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=1, random_state=0)"),
    R("Run the deep forest", "forest.py", "Compare both scores with the run before.", ex("forest1"), "forest.json",
      recall=("A forest is near 100% on the days it learned from, and no better on 2015. What does that tell you?", ["It is a great forecaster", "It learned the past by heart; only the test year shows its real skill", "The test year is wrong"], 1, "The past is easy to remember. A forecast is judged on days it has never seen.")),
]}

m7 = {"title": "The forecast that cheats", "goal": "By the end of this part you will have seen a forecast score 97.8% by using tomorrow's rain as an input, and you will know to ask of every input: would I have it before the day I forecast?", "steps": [
    W("Give the model tomorrow's rain", "leak.py", "A tempting mistake: shift the rain amount up a row too, and use it. The model gets a number from tomorrow.",
      "Seventeen lines in colour. The tab of leak.py shows no white dot.", LEAK,
      "`precipitation_tomorrow` is tomorrow's rain in millimetres, moved onto today's row with `shift(-1)`, the same trick as the answer. Then the same model as before, with it as a fifth input."),
    R("Run the cheating forecast", "leak.py", "Compare with your honest best.", ex("leak"), "leak.csv",
      guess=("With tomorrow's rain amount as an input, how often is the forecast right?", ["About 72%, as before", "About 97%", "About 50%"], 1, ex("leak_guess", "")),
      recall=("Why can't a real forecast use precipitation_tomorrow?", ["It has gaps", "On the day you forecast, tomorrow's rain hasn't happened yet", "It is in millimetres"], 1, "A score that is too good often means a leak: a number from after the moment you predict.")),
    C("Take the cheat out", "leak.py", "Now take the leaked input out of the list, and see the honest score come back.",
      "The inputs line has 4 names again. The tab shows no white dot.",
      'inputs = ["precipitation", "temp_max", "temp_min", "wind", "precipitation_tomorrow"]', 'inputs = ["precipitation", "temp_max", "temp_min", "wind"]'),
    R("Run the honest forecast", "leak.py", "Compare with the cheating run.", ex("honest"), "leak.csv"),
]}

m8 = {"title": "Do it again on new data: Apple's share price", "goal": "By the end of this part you will have tried the same tricks on Apple's share price, with less help, and found an honest answer: yesterday doesn't tell you tomorrow, and a model that seems to learn only remembers.", "steps": [
    W("Load Apple's share price", "stock.py", "New data: Apple's share price at the close of each trading day, 2015 to 2017. Can the weather tricks forecast tomorrow's move?",
      "Sixteen lines in colour, with words and numbers in place of the ___. The tab of stock.py shows no white dot.", STOCK1,
      "`pct_change()` is the change from the day before, as a share (times 100: a percent). up_tomorrow compares tomorrow's close (`shift(-1)`) with today's. `iloc[:-1]` drops the last day: it has no tomorrow.",
      blanks=blank(STOCK1, ('df["change_yesterday"] = df["change"].shift(1)', 'df["change_yesterday"] = df["change"].shift(___)'), ('df["up_tomorrow"] = (df["AAPL.Close"].shift(-1) > df["AAPL.Close"]).astype(int)', 'df["up_tomorrow"] = (df["AAPL.Close"].shift(___) > df["AAPL.Close"]).astype(int)')),
      think="Remember the rain: which shift gives each row the day before's value, and which gives the next day's?"),
    R("Load the share price", "stock.py", "How often does the price go up the next day?", ex("stock_load"), "apple.png",
      look="It falls from about 130 dollars in 2015 to about 90 in 2016, then climbs back to over 130 in 2017. Could you have told the day before which way each day would go?"),
    W("Split by date, and forecast", "stock.py", "The same ideas as for the rain: split by time, a baseline, a forest, scored on the past and on new days.",
      "Twelve more lines in colour, with words in place of the ___. The tab shows no white dot.", STOCK2,
      "The first 75% of days train, the last 25% test: split by time, as for the rain. The baseline always says up.",
      blanks=blank(STOCK2, ('forest.fit(train[inputs], train["up_tomorrow"])', 'forest.___(train[inputs], train["up_tomorrow"])'), ('test = df.iloc[cut:]', 'test = df.iloc[___:]')),
      think="Which method trains? And where does the test part start?"),
    R("Forecast the share price", "stock.py", "Compare the forest's two numbers, and the baseline.", ex("stock"), "stock.json",
      guess=("Can the forest forecast if Apple goes up tomorrow better than always saying up?", ["Yes, easily", "No: it scores well on the past, and worse than the baseline on new days"], 1, ex("stock_guess", "")),
      recall=("What did the share price teach that the rain didn't?", ["Forests don't work on money", "Some things can't be forecast from the past: a high score on old days means nothing", "Always use more inputs"], 1, "If yesterday's move told you tomorrow's, everyone would trade on it, and it would stop working. The honest test shows it.")),
    C("Let the stock trees learn by heart", "stock.py", "Your own experiment, as on the rain: min_samples_leaf=1.",
      "The forest line now says min_samples_leaf=1. The tab shows no white dot.",
      "forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=10, random_state=0)", "forest = RandomForestClassifier(n_estimators=200, min_samples_leaf=1, random_state=0)"),
    R("Run the deep stock forest", "stock.py", "Look at the gap between the two numbers.", ex("stock1"), "stock.json"),
]}

course = {
    "idea": {
        "title": "Will It Rain Tomorrow?",
        "pitch": "Forecast tomorrow's rain in Seattle from four years of real weather, beat a forecast that is harder than it looks, catch a forecast that cheats, then try the same tricks on Apple's share price.",
        "whyItFits": "Time changes everything in ML: the answer is tomorrow, you can't learn from the future, and the simplest forecast, 'like today', is hard to beat. The share price ends it with an honest answer.",
        "skillsTaught": ["Dates and time in pandas", "shift: yesterday and tomorrow", "Splitting by time", "Smart baselines", "Logistic regression and forests", "Leaks from the future", "When ML can't predict"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that turn 1,461 days of Seattle weather into forecasts, from 60.4% and 70.3% baselines to a 72.5% model, pictures of the seasons, a cheating forecast caught at 97.8%, and a share price forecast that honestly fails.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Will It Rain Tomorrow?"},
            {"kind": "chart", "label": "Days with rain, by month"},
            {"kind": "table", "label": "Baselines against your forecast"},
            {"kind": "text", "label": "A leak, caught"},
            {"kind": "chart", "label": "Apple's share price"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6, m7, m8],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
