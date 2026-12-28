# Builds src/core/courses/spam-filter.json. Run: python3 build.py <out.json>
import json, sys

SMS = "https://raw.githubusercontent.com/justmarkham/pycon-2016-tutorial/refs/heads/master/data/sms.tsv"
REVIEWS = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/refs/heads/main/data/2020/2020-05-05/user_reviews.tsv"
SPLIT = 'train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])'


import re as _re
_WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five".split()
def _count(expect, code):
    """The "N lines in colour" in a write step's text, counted from its code (blank lines too, as the editor shows them)."""
    n = len(code.strip("\n").split("\n"))
    return _re.sub(r"^\S+?(?=( more)? lines? in colour)", _WORDS[n].capitalize(), expect)

def W(title, file, why, expect, code, explain, blanks=None, think=None, search=None, **more):
    s = {"type": "write", "title": title, "file": file, "why": why, "expect": _count(expect, code), "code": code.strip("\n"), "explain": explain}
    if blanks: s["blanks"] = blanks.strip("\n"); s["think"] = think
    if search: s["search"] = search
    s.update(more)
    return s

def G(title, file, why, expect, code, explain):
    return {"type": "given", "title": title, "file": file, "why": why, "expect": expect, "code": code.strip("\n"), "explain": explain}

def R(title, file, why, expect, makes, guess=None, look=None, recall=None):
    s = {"type": "run", "title": title, "file": file, "why": why, "expect": expect, "makes": makes}
    if look: s["look"] = look
    if recall:
        q, choices, ans, ex = recall
        s.update({"recall": q, "recallChoices": choices, "recallAnswer": ans, "recallExplain": ex})
    if guess:
        q, choices, ans, ex = guess
        s["guess"] = {"question": q, "choices": choices, "answer": ans, "explain": ex}
    return s

def F(title, file, why, expect, page, open=None, link=None, point=None, think=None, search=None, recall=None):
    """A find step: the learner finds a resource on its real website, with Gaide on the screen. Help fades: early
    ones `open` where to start and `point` at the link; later ones give only the goal. `link` shows after a try."""
    s = {"type": "find", "title": title, "file": file, "why": why, "expect": expect, "page": page}
    for k, v in [("open", open), ("link", link), ("point", point), ("think", think), ("search", search)]:
        if v: s[k] = v
    if recall:
        q, choices, ans, x = recall
        s.update({"recall": q, "recallChoices": choices, "recallAnswer": ans, "recallExplain": x})
    return s

def C(title, file, why, expect, replaces, line):
    return {"type": "change", "title": title, "file": file, "why": why, "expect": expect, "replaces": replaces, "line": line}

E = json.load(open(sys.argv[2]))
def ex(key, fallback="It runs with no error."):
    return E.get(key, fallback)

m1 = {"title": "Get the messages", "goal": "By the end of this part you will have clean_messages.csv: 5,169 real text messages, each marked spam or not, with no message in twice.", "steps": [
    F("Find the data's home page", "fetch_data.py",
      "Every real dataset has a home page that says what is in it, who made it, and how you may use it. The UCI Machine Learning Repository is one of the oldest homes of free ML data. Search it for spam and open the SMS Spam Collection.",
      "The SMS Spam Collection page: 5574 instances (one per message), made by researchers in Brazil and Spain from UK and Singapore texts, with a CC BY 4.0 licence.",
      r"archive\.ics\.uci\.edu/dataset/228", open="https://archive.ics.uci.edu/", link="https://archive.ics.uci.edu/dataset/228/sms+spam+collection",
      point={"text": "Search datasets", "role": "AXTextField"},
      think="Click the search box at the top (Search datasets…), type spam and press Return. Then click SMS Spam Collection.",
      search="UCI SMS Spam Collection",
      recall=("What does the data's CC BY 4.0 licence let you do?", ["Nothing: the data is private", "Use and share it, if you say who made it", "Only read it on the website"], 1, "CC BY means anyone may use and share it, with credit to its makers. Check a dataset's licence before you build on it.")),
    F("Find a copy pandas can read", "fetch_data.py",
      "UCI's Download button gives a .zip, with the messages and a readme inside: pandas can't read that in one line. A teacher, Kevin Markham, keeps the same messages as one plain file in his tutorial on GitHub, where most code and much data lives. Open the file, then its Raw view: the address bar then holds a link pandas can read.",
      "A page of plain text: on each line, ham or spam, a tab, then the message. Copy its address: click the address bar and press ⌘C.",
      r"raw\.githubusercontent\.com/justmarkham/pycon-2016-tutorial/(refs/heads/)?master/data/sms\.tsv",
      open="https://github.com/justmarkham/pycon-2016-tutorial/tree/master/data", link=SMS,
      point={"text": "sms.tsv"},
      think="Click sms.tsv in the list of files. Then click Raw. On the page that opens, click the address bar and press ⌘C.",
      search="github raw file link"),
    W("Write the download script", "fetch_data.py",
      "You get the messages once and keep a copy in your folder. Every later script reads the copy: no wait, no internet. The link is the one you just copied.",
      "Seven lines in colour, with your link in place of the ___. The tab of fetch_data.py shows no white dot.",
      f'''
import pandas as pd

url = "{SMS}"
print("Downloading the text messages...")
df = pd.read_csv(url, sep="\\t", header=None, names=["label", "message"])
df.to_csv("raw_messages.csv", index=False)
print(f"Saved {{len(df)}} messages to raw_messages.csv")
''',
      "The file is a .tsv: a tab (`\\t`) between the columns, not a comma. It has no header row, so `header=None` and `names=` give the two columns their names: label (spam or ham, a normal message) and message. The UCI page said 5574 messages: your run will say how many there really are.",
      blanks=f'''
import pandas as pd

url = "___"
print("Downloading the text messages...")
df = pd.read_csv(url, sep="\\t", header=None, names=["label", "message"])
df.to_csv("raw_messages.csv", index=False)
print(f"Saved {{len(df)}} messages to raw_messages.csv")
''',
      think="Paste the Raw link you copied (⌘V) between the quotes."),
    R("Download the messages", "fetch_data.py",
      "Now the data is in your folder as raw_messages.csv.",
      ex("fetch"), "raw_messages.csv"),
    W("Look at the messages before you use them", "look.py",
      "A model believes every message you give it. First you look: how many there are, how many are spam, what spam looks like, and what is wrong with the file.",
      "Twelve lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.",
      '''
import pandas as pd

df = pd.read_csv("raw_messages.csv")
print(df.shape)
print(df.head())
print(df["label"].value_counts())
share = (df["label"] == "spam").mean() * 100
print(f"Spam: {share:.1f}% of all messages")
print("Three spam messages:")
for text in df[df["label"] == "spam"]["message"].head(3):
    print(" -", text)
print("Messages in twice:", df.duplicated().sum())
df["label"].value_counts().to_csv("label_counts.csv")
''',
      "`shape` is (rows, columns). `value_counts()` counts each label. `(df[\"label\"] == \"spam\")` is True or False for each message, and the mean of True/False is the share that is True. `df[df[\"label\"] == \"spam\"]` keeps only the rows where that is True: the spam messages. The `for` loop prints the first 3 of them. `duplicated()` marks each row that is the same as an earlier one, and `.sum()` counts them.",
      blanks='''
import pandas as pd

df = pd.read_csv("raw_messages.csv")
print(df.shape)
print(df.head())
print(df["label"].___())
share = (df["label"] == "spam").mean() * 100
print(f"Spam: {share:.1f}% of all messages")
print("Three spam messages:")
for text in df[df["label"] == "spam"]["message"].head(3):
    print(" -", text)
print("Messages in twice:", df.duplicated().sum())
df["label"].value_counts().to_csv("label_counts.csv")
''',
      think="Which pandas method counts how many times each value is in a column? It is used again on the last line.", search="pandas value_counts"),
    R("Look at the messages", "look.py",
      "Each line of output is something to know before you build: how rare spam is, what it says, and what to clean.",
      ex("look"), "label_counts.csv",
      guess=("Of 5,572 real text messages, how many do you think are spam?", ["About 1 in 2", "About 1 in 8", "About 1 in 100"], 1, ex("look_guess", "")),
      recall=("Why do you look at a dataset before you train a model on it?", ["A model can't read CSV files", "To find what is odd or wrong, like messages in twice, before the model learns it as true", "It makes training faster"], 1, "A model learns from every row you give it, the wrong ones too. Looking first showed 403 messages in twice.")),
    W("Remove the repeats and mark spam as 1", "clean.py",
      "A message in twice counts twice: if one copy ends up in the training and one in the test, the test is too easy. A model also needs numbers, not words, so spam becomes 1 and ham 0.",
      "Eight lines in colour. The tab of clean.py shows no white dot.",
      '''
import pandas as pd

df = pd.read_csv("raw_messages.csv")
df = df.drop_duplicates()
df["spam"] = (df["label"] == "spam").astype(int)
df["length"] = df["message"].str.len()
print(f"{len(df)} messages left, {df['spam'].sum()} of them spam")
print(df.groupby("label")["length"].mean().round(1))
df.to_csv("clean_messages.csv", index=False)
''',
      "`drop_duplicates()` keeps the first copy of each row. `.astype(int)` turns True and False into 1 and 0. `.str.len()` is the number of characters in each message: letters, spaces, numbers and signs. `groupby(\"label\")` splits the messages into ham and spam, and `.mean()` gives each group's average length.",
      blanks='''
import pandas as pd

df = pd.read_csv("raw_messages.csv")
df = df.___()
df["spam"] = (df["label"] == "spam").astype(int)
df["length"] = df["message"].str.len()
print(f"{len(df)} messages left, {df['spam'].sum()} of them spam")
print(df.groupby("label")["length"].mean().round(1))
df.to_csv("clean_messages.csv", index=False)
''',
      think="Which pandas method takes out every row that is the same as an earlier one?", search="pandas drop_duplicates"),
    R("Clean the messages", "clean.py",
      "Now every later script reads clean_messages.csv, with each message once and a spam column of 0 and 1.",
      ex("clean"), "clean_messages.csv"),
]}

m2 = {"title": "A baseline: the filter that does nothing", "goal": "By the end of this part you will know how a filter that never says spam scores: 87.4% right, and it catches no spam at all. Every filter after this must beat it, and catch spam too.", "steps": [
    W("Keep some messages for the test", "baseline.py",
      "You test a filter on messages it never learned from, like new texts on a real phone. A quarter of the messages are kept back for that.",
      "Eight lines in colour. The tab of baseline.py shows no white dot.",
      f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split

df = pd.read_csv("clean_messages.csv")
{SPLIT}
print(f"{{len(train)}} messages to learn from, {{len(test)}} to test on")
print(f"Spam in the test: {{test['spam'].sum()}}")
''',
      "`train_test_split` shuffles the rows and cuts them in two: `test_size=0.25` keeps 25% for the test. `random_state=42` makes the shuffle the same every time, so your numbers match these. `stratify=df[\"spam\"]` keeps the same share of spam in both parts: with rare spam, a plain shuffle could leave the test with too little.",
      search="train_test_split stratify"),
    W("Score a filter that never says spam", "baseline.py",
      "The simplest filter lets every message through. With rare spam, it is right most of the time. That number is the one to beat, and it shows why being right most of the time isn't enough.",
      "Six more lines in colour, with a number in place of the ___. The tab shows no white dot.",
      '''
guesses = pd.Series(0, index=test.index)
accuracy = (guesses == test["spam"]).mean() * 100
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
print(f"Never say spam: {accuracy:.1f}% right")
print(f"Spam caught: {caught} of {test['spam'].sum()}")
json.dump({"baseline_accuracy": round(accuracy, 1)}, open("baseline.json", "w"))
''',
      "`pd.Series(0, index=test.index)` is a 0 (not spam) for every test message. `guesses == test[\"spam\"]` is True where the guess is right, and its mean is the share right. `&` means both: guessed spam and really spam. The last line saves the score, so Gaide can keep it in your scores.",
      blanks='''
guesses = pd.Series(___, index=test.index)
accuracy = (guesses == test["spam"]).mean() * 100
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
print(f"Never say spam: {accuracy:.1f}% right")
print(f"Spam caught: {caught} of {test['spam'].sum()}")
json.dump({"baseline_accuracy": round(accuracy, 1)}, open("baseline.json", "w"))
''',
      think="Spam is 1 and ham is 0. Which number is the guess of a filter that never says spam?"),
    R("Score the do-nothing filter", "baseline.py",
      "This is the number every filter must beat. Look at both lines.",
      ex("baseline"), "baseline.json",
      guess=("A filter that never says spam: how often is it right on the test messages?", ["About 50%", "About 87%", "0%: it never catches anything"], 1, ex("baseline_guess", "")),
      recall=("A filter is right 87% of the time. Why can that still be useless?", ["87% is always bad", "With rare spam, saying 'not spam' every time is already 87% right, and catches nothing", "Accuracy can't be measured on text"], 1, "When one answer is rare, accuracy hides it. You also count the spam caught: here 0.")),
]}

m3 = {"title": "Words into numbers", "goal": "By the end of this part you will have turned text into a table of word counts, the way every word-counting filter sees a message, and you will know which words spam uses most.", "steps": [
    W("Count the words in three tiny texts", "words.py",
      "A model can only do maths on numbers. The simplest way to turn text into numbers: one column per word, and in each row, how many times the message has that word.",
      "Nine lines in colour. The tab of words.py shows no white dot.",
      '''
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer

texts = ["call me later", "call now to win a prize", "win win win"]
vec = CountVectorizer()
counts = vec.fit_transform(texts)
table = pd.DataFrame(counts.toarray(), columns=vec.get_feature_names_out(), index=texts)
print(table)
table.to_csv("tiny_counts.csv")
''',
      "`CountVectorizer` learns the words (`fit`) and counts them in each text (`transform`); `fit_transform` does both. It keeps the counts in a compact form, and `.toarray()` makes a normal table of them. `get_feature_names_out()` is the list of words it learned: the columns.",
      search="CountVectorizer"),
    R("Count the words", "words.py",
      "Look at the table: one row per text, one column per word.",
      ex("tiny"), "tiny_counts.csv",
      guess=("The three texts are \"call me later\", \"call now to win a prize\" and \"win win win\". How many columns will the table have?", ["3, one per text", "7", "8, one per different word"], 1, ex("tiny_guess", "7: CountVectorizer leaves out words of one letter, so \"a\" is gone. The row for \"win win win\" has a 3 under win: the order of the words is lost, only the counts are kept.")),
      recall=("How does CountVectorizer turn a message into numbers?", ["One number per letter", "One column per word, with how many times the message has it", "It gives each message a score from 0 to 1"], 1, "Each different word is a column, and each message is a row of counts. The order of the words is lost.")),
    W("Count the words in every message", "words.py",
      "Now the same on all the messages. You see how many different words people text, and which words spam uses the most.",
      "Nine more lines in colour. The tab shows no white dot.",
      '''
df = pd.read_csv("clean_messages.csv")
vec = CountVectorizer()
counts = vec.fit_transform(df["message"])
print(f"{counts.shape[0]} messages, {counts.shape[1]} different words")
is_spam = df["spam"].values == 1
spam_counts = counts[is_spam].toarray().sum(axis=0)
top = pd.Series(spam_counts, index=vec.get_feature_names_out()).sort_values(ascending=False).head(10)
print(top)
top.to_csv("top_counts.csv")
''',
      "`counts.shape` is (messages, words). `counts[is_spam]` keeps only the rows of spam messages, and `.sum(axis=0)` adds up each column: how many times spam uses each word. `sort_values(ascending=False)` puts the biggest first, and `head(10)` keeps 10."),
    R("Find spam's favourite words", "words.py",
      "Look at the top 10. Some are what you would expect of spam. Others are common in every text.",
      ex("words"), "top_counts.csv"),
]}

m4 = {"title": "Your first spam filter", "goal": "By the end of this part you will have trained a filter that learns which words mean spam: 98.4% right, and it catches 149 of the 163 spam messages in the test.", "steps": [
    W("Count the words of the training messages", "nb.py",
      "The filter learns its words from the training messages only. If it also learned from the test messages, the test would no longer be a fair one.",
      "Twelve lines in colour. The tab of nb.py shows no white dot.",
      f'''
import json
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.metrics import accuracy_score

df = pd.read_csv("clean_messages.csv")
{SPLIT}
vec = CountVectorizer()
train_counts = vec.fit_transform(train["message"])
test_counts = vec.transform(test["message"])
''',
      "The same split as in baseline.py, so the test messages are the same. `fit_transform` on the training messages learns the words and counts them. On the test messages it is only `transform`: it counts the words it already knows, and a word it never saw is left out, like a new word on a real phone.",
      blanks=f'''
import json
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.metrics import accuracy_score

df = pd.read_csv("clean_messages.csv")
{SPLIT}
vec = CountVectorizer()
train_counts = vec.fit_transform(train["message"])
test_counts = vec.___(test["message"])
''',
      think="On the test messages, the vectorizer must only count the words it already learned, not learn new ones. Which method does that: fit_transform, or the one without fit?"),
    W("Train the filter and score it", "nb.py",
      "In the last part, a count of spam's words alone found \"to\" and \"you\". Naive Bayes compares: it learns how often each word is in spam and how often in normal messages. A word common in both, like \"to\", tells it little. For a new message, it weighs up every word: \"prize\" pushes towards spam, \"later\" towards normal.",
      "Ten more lines in colour, with words in place of the ___. The tab shows no white dot.",
      '''
model = MultinomialNB()
model.fit(train_counts, train["spam"])
guesses = model.predict(test_counts)
accuracy = accuracy_score(test["spam"], guesses) * 100
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
false_alarms = ((guesses == 1) & (test["spam"] == 0)).sum()
print(f"Word counting: {accuracy:.1f}% right")
print(f"Spam caught: {caught} of {test['spam'].sum()}")
print(f"Normal messages flagged as spam: {false_alarms}")
json.dump({"words_accuracy": round(accuracy, 1)}, open("words.json", "w"))
''',
      "`MultinomialNB` is a Naive Bayes model for counts. `fit` learns from the training counts and their labels. `predict` gives a 0 or 1 for each test message. `accuracy_score` is the share of guesses that are right. A false alarm is a normal message the filter calls spam: on a real phone, a text from a friend you never see.",
      blanks='''
model = MultinomialNB()
model.___(train_counts, train["spam"])
guesses = model.___(test_counts)
accuracy = accuracy_score(test["spam"], guesses) * 100
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
false_alarms = ((guesses == 1) & (test["spam"] == 0)).sum()
print(f"Word counting: {accuracy:.1f}% right")
print(f"Spam caught: {caught} of {test['spam'].sum()}")
print(f"Normal messages flagged as spam: {false_alarms}")
json.dump({"words_accuracy": round(accuracy, 1)}, open("words.json", "w"))
''',
      think="Every scikit-learn model has the same two methods: one learns from the training data, the other gives a guess for new data. What are they called?", search="MultinomialNB"),
    R("Train your spam filter", "nb.py",
      "The real test: messages it never saw. Compare it with the do-nothing filter's 87.4%, and look at the spam caught.",
      ex("nb"), "words.json",
      guess=("The do-nothing filter was 87.4% right and caught 0 spam. What will a filter that only counts words do?", ["About the same: counting words is too simple", "About 92%, and catch half the spam", "About 98%, and catch most of the spam"], 2, ex("nb_guess", "")),
      recall=("Why does the vectorizer learn its words from the training messages only?", ["It is faster", "So the test messages stay new to the filter, as real new texts would be", "The test messages have no words"], 1, "If the test messages helped build the filter, its test score would be too good to be true.")),
]}

m5 = {"title": "Where it goes wrong", "goal": "By the end of this part you will have read the spam it missed and the normal messages it blocked, and you will have a picture of the 15 words that most mean spam.", "steps": [
    W("Print the messages it got wrong", "nb.py",
      "A score says how often the filter is wrong. Reading the mistakes says why: that is how you find what to fix.",
      "Seven more lines in colour. The tab shows no white dot.",
      '''
test = test.assign(guess=guesses)
print("Spam it missed:")
for text in test[(test["spam"] == 1) & (test["guess"] == 0)]["message"].head(4):
    print(" -", text)
print("Normal messages it called spam:")
for text in test[(test["spam"] == 0) & (test["guess"] == 1)]["message"].head(4):
    print(" -", text)
''',
      "`assign(guess=guesses)` adds the filter's guesses as a column. Then each `for` loop picks the rows where the label and the guess differ, and prints the first 4."),
    W("Find the words that mean spam", "nb.py",
      "The filter learned a number for each word: how much more often it is in spam than in normal messages. The biggest ones are what it looks for.",
      "Nine more lines in colour. The tab shows no white dot.",
      '''
import matplotlib.pyplot as plt

spamminess = model.feature_log_prob_[1] - model.feature_log_prob_[0]
words = pd.Series(spamminess, index=vec.get_feature_names_out()).sort_values()
print("Most spammy:", list(words.index[-10:]))
print("Most normal:", list(words.index[:10]))
words.tail(15).plot.barh(title="The 15 words that most mean spam")
plt.tight_layout()
plt.savefig("spam_words.png")
''',
      "`feature_log_prob_` holds, for each word, how likely it is in normal messages (row 0) and in spam (row 1), as logarithms (logs). With logs, \"how many times more often\" becomes a subtraction: row 1 minus row 0 is big for words that are many times more common in spam, near 0 for words common in both, and below 0 for words of normal messages. `sort_values()` puts them in order, and `tail(15)` keeps the 15 spammiest. `barh` draws them as bars."),
    R("See what it looks for", "nb.py",
      "The missed spam and the blocked messages show its limits. The picture shows what it learned.",
      ex("mistakes"), "spam_words.png",
      look="The longest bars: words like claim, prize and guaranteed, and numbers like 150p and 1000. Spam sells, asks you to call or text, and has web addresses (www, co, uk) and prices (150p).",
      recall=("How do you find out why a model makes mistakes?", ["Train it longer", "Read the cases it gets wrong, and what it learned", "Use more columns"], 1, "The missed spam here has few spam words in it. Reading the mistakes shows what the model can't see.")),
]}

m6 = {"title": "Strict or careful", "goal": "By the end of this part you will have moved the line where the filter says spam, and seen the trade: at 0.99 it blocks no normal message at all, and still catches 138 of the 163 spam messages.", "steps": [
    W("Say spam only when it is sure enough", "nb.py",
      "The filter doesn't only say yes or no: it gives a chance from 0 to 1. Where you draw the line is your choice: a false alarm hides a friend's text, a miss lets spam through.",
      "Five more lines in colour. The tab shows no white dot.",
      '''
threshold = 0.5
chances = model.predict_proba(test_counts)[:, 1]
strict = chances >= threshold
print(f"Line at {threshold}: {(strict & (test['spam'] == 1)).sum()} spam caught, {(strict & (test['spam'] == 0)).sum()} false alarms")
''',
      "`predict_proba` gives two chances for each message: not spam and spam. `[:, 1]` keeps the second one. `chances >= threshold` is True for each message the filter would block. At 0.5, that is the same as `predict`.",
      blanks='''
threshold = 0.5
chances = model.predict_proba(test_counts)[:, ___]
strict = chances >= threshold
print(f"Line at {threshold}: {(strict & (test['spam'] == 1)).sum()} spam caught, {(strict & (test['spam'] == 0)).sum()} false alarms")
''',
      think="predict_proba gives two columns: the chance of class 0 (not spam) and of class 1 (spam). Which column number is spam?", search="predict_proba"),
    R("Run it with the line at 0.5", "nb.py",
      "At 0.5 it is the filter you already have. Note the two numbers on the last line.",
      ex("t50"), "spam_words.png"),
    C("Make the filter very careful", "nb.py",
      "An experiment: block a message only when the filter is 99% sure. Fewer friends' texts lost. How much spam gets through?",
      "The threshold line now says 0.99. The tab shows no white dot.",
      "threshold = 0.5", "threshold = 0.99"),
    R("Run the careful filter", "nb.py",
      "Compare the last line with the run before.",
      ex("t99"), "spam_words.png",
      guess=("With the line at 0.99 instead of 0.5, what happens?", ["It blocks no normal messages, and misses only a few more spam", "It catches more spam", "It catches no spam at all"], 0, ex("t99_guess", ""))),
]}

m7 = {"title": "Try it on your own texts, then trick it", "goal": "By the end of this part you will have a filter that judges any text you write, you will have fooled it with one simple trick, and you will have fixed it so the trick no longer works, and checked that the fix is no worse on the test messages.", "steps": [
    W("Write texts of your own", "try_it.py",
      "A real filter judges new texts. This one learns from all 5,169 messages, then tells you its chance of spam for each text in your list.",
      "Twenty lines in colour. The tab of try_it.py shows no white dot.",
      '''
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB

df = pd.read_csv("clean_messages.csv")
vec = CountVectorizer()
model = MultinomialNB()
model.fit(vec.fit_transform(df["message"]), df["spam"])
my_texts = [
    "Hey are we still on for pizza tonight?",
    "WINNER! You have won a FREE prize. Call now to claim",
    "Can you call me when you get home",
    "Congratulations you won a free ticket, text WIN to 80086",
]
chances = model.predict_proba(vec.transform(my_texts))[:, 1]
with open("verdicts.txt", "w") as f:
    for text, chance in zip(my_texts, chances):
        line = f"{chance * 100:5.1f}% spam   {text}"
        print(line)
        f.write(line + "\\n")
''',
      "This time there is no test part: to judge new texts, the filter learns from every message. `my_texts` is a list: you can add your own texts later, one per line in quotes, each with a comma. `zip` goes through the texts and their chances together. Each verdict is printed and saved in verdicts.txt."),
    R("Judge your texts", "try_it.py",
      "Read each verdict. Does it agree with you?",
      ex("try"), "verdicts.txt"),
    C("Hide the spam words", "try_it.py",
      "Spammers know filters look for words like FREE and prize, so they change a letter or two. Try it: the same message, with numbers in place of some letters.",
      "The WINNER line now has numbers in its words. The tab shows no white dot.",
      '"WINNER! You have won a FREE prize. Call now to claim",', '"W1NNER! You have w0n a FR33 pr1ze. C4ll n0w to cla1m",'),
    R("Try to fool the filter", "try_it.py",
      "Find the W1NNER line in the output.",
      ex("trick"), "verdicts.txt",
      guess=("The same spam text, with W1NNER, FR33 and pr1ze. Will the filter still catch it?", ["Yes: it is obviously spam", "No: to the filter these are new words it never saw"], 1, ex("trick_guess", ""))),
    C("Count pieces of words, not whole words", "try_it.py",
      "The fix: count short pieces of 2 to 4 letters, not whole words. \"FR33\" is a new word, but it still has the piece \"fr\", and \"pr1ze\" still has \"pr\" and \"ze\".",
      "The vec line now says analyzer=\"char_wb\". The tab shows no white dot.",
      "vec = CountVectorizer()", 'vec = CountVectorizer(analyzer="char_wb", ngram_range=(2, 4))'),
    R("Try the trick again", "try_it.py",
      "Find the W1NNER line again, and check the normal texts are still let through.",
      ex("fixed"), "verdicts.txt",
      guess=("Now the filter counts pieces of 2 to 4 letters. What happens to the W1NNER text?", ["It is still let through", "It is caught: the pieces give it away", "Every text is now called spam"], 1, ex("fixed_guess", "")),
      recall=("Why did counting pieces of words catch W1NNER when counting words did not?", ["Pieces are faster to count", "W1NNER is a new word, but its pieces like \"nn\" and \"er\" are known spam pieces", "It ignores numbers"], 1, "A whole new word means nothing to a word counter. Its pieces are still there, and spam uses them.")),
    W("Check the fix on the test messages", "pieces.py",
      "The fix caught W1NNER, but you tried it on four texts only. A fix for one trick can break other things. Score it on the same test messages as the word filter, which got 149 spam caught and 7 false alarms.",
      "Sixteen lines in colour, with words in place of the ___. The tab of pieces.py shows no white dot.",
      f'''
import json
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB

df = pd.read_csv("clean_messages.csv")
{SPLIT}
vec = CountVectorizer(analyzer="char_wb", ngram_range=(2, 4))
model = MultinomialNB()
model.fit(vec.fit_transform(train["message"]), train["spam"])
guesses = model.predict(vec.transform(test["message"]))
accuracy = (guesses == test["spam"]).mean() * 100
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
false_alarms = ((guesses == 1) & (test["spam"] == 0)).sum()
print(f"Pieces: {{accuracy:.1f}}% right")
print(f"Spam caught: {{caught}} of {{test['spam'].sum()}}")
print(f"Normal messages flagged as spam: {{false_alarms}}")
json.dump({{"pieces_accuracy": round(accuracy, 1)}}, open("pieces.json", "w"))
''',
      "The same split as in nb.py, so the test messages are the same. The only change from nb.py is the vectorizer: it counts pieces of 2 to 4 characters, as in try_it.py. Then it learns from the training messages only, and is scored on the test messages.",
      blanks=f'''
import json
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB

df = pd.read_csv("clean_messages.csv")
{SPLIT}
vec = CountVectorizer(analyzer="char_wb", ngram_range=(2, 4))
model = MultinomialNB()
model.fit(vec.___(train["message"]), train["spam"])
guesses = model.predict(vec.___(test["message"]))
accuracy = (guesses == test["spam"]).mean() * 100
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
false_alarms = ((guesses == 1) & (test["spam"] == 0)).sum()
print(f"Pieces: {{accuracy:.1f}}% right")
print(f"Spam caught: {{caught}} of {{test['spam'].sum()}}")
print(f"Normal messages flagged as spam: {{false_alarms}}")
json.dump({{"pieces_accuracy": round(accuracy, 1)}}, open("pieces.json", "w"))
''',
      think="On the training messages, the vectorizer learns the pieces and counts them. On the test messages, it only counts. Which two methods are these?"),
    R("Score the fix", "pieces.py",
      "Compare all three numbers with the word filter: 98.4% right, 149 caught, 7 false alarms.",
      ex("pieces"), "pieces.json",
      guess=("Counting pieces caught W1NNER. On the real test messages, what will it do?", ["Worse: many more false alarms", "About the same, or a little better", "It catches every spam message"], 1, ex("pieces_guess", ""))),
]}

m8 = {"title": "A neural network in PyTorch", "goal": "By the end of this part you will have trained your own neural network on the word counts, and seen that a bigger tool is not always better: it does as well as word counting, not better, and longer training only makes it learn the training texts by heart.", "steps": [
    G("Turn the counts into tensors", "net.py",
      "PyTorch works on tensors: tables of numbers it can train on. This keeps the 1,000 most common words, and for each message, whether it has each one.",
      "net.py is in your folder, with 17 lines.",
      f'''
import json
import pandas as pd
import torch
import matplotlib.pyplot as plt
from torch import nn
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split

torch.manual_seed(0)
df = pd.read_csv("clean_messages.csv")
{SPLIT}
vec = CountVectorizer(max_features=1000, binary=True)
train_x = torch.tensor(vec.fit_transform(train["message"]).toarray(), dtype=torch.float32)
test_x = torch.tensor(vec.transform(test["message"]).toarray(), dtype=torch.float32)
train_y = torch.tensor(train["spam"].values, dtype=torch.float32)
test_y = torch.tensor(test["spam"].values, dtype=torch.float32)
print(train_x.shape)
''',
      "`max_features=1000` keeps the 1,000 most common words, so the network has 1,000 inputs. `binary=True` gives 1 if a message has the word and 0 if not. `torch.tensor(..., dtype=torch.float32)` turns the table into a tensor. `torch.manual_seed(0)` makes the network start the same way every time, so your numbers match these."),
    W("Build the network", "net.py",
      "1,000 inputs, one per word. A hidden layer of 16 units finds mixes of words that go together. One output: big means spam.",
      "Three more lines in colour, with numbers in place of the ___. The tab shows no white dot.",
      '''
model = nn.Sequential(nn.Linear(1000, 16), nn.ReLU(), nn.Linear(16, 1))
loss_fn = nn.BCEWithLogitsLoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
''',
      "`nn.Linear(1000, 16)` takes the 1,000 word inputs to 16 hidden units. `nn.ReLU()` turns each unit's negative numbers into 0: without it, the two layers would be no better than one straight line. `nn.Linear(16, 1)` gives one number. The output is a raw score, called a logit: above 0 means spam, below 0 means normal. `BCEWithLogitsLoss` is the loss for a yes-or-no answer: it is small when the score is high for spam and low for normal messages. `Adam` is the optimizer that nudges the weights.",
      blanks='''
model = nn.Sequential(nn.Linear(___, 16), nn.ReLU(), nn.Linear(16, ___))
loss_fn = nn.BCEWithLogitsLoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
''',
      think="How many inputs does each message have (max_features)? And how many numbers does the network give for one message, to say spam or not?", search="nn.Linear"),
    W("Write the training loop", "net.py",
      "Every network trains the same way: guess, measure the loss, find how each weight should move, move it. One pass over all the training messages is called an epoch. Here there are 30 epochs.",
      "Eight more lines in colour. The tab shows no white dot.",
      '''
losses = []
for epoch in range(30):
    optimizer.zero_grad()
    loss = loss_fn(model(train_x).squeeze(1), train_y)
    loss.backward()
    optimizer.step()
    losses.append(loss.item())
print(f"Loss: {losses[0]:.3f} at the start, {losses[-1]:.3f} at the end")
''',
      "`zero_grad()` clears the last step's directions. `model(train_x)` gives one number per message, and `.squeeze(1)` makes it a flat list like train_y. `backward()` finds how each weight should move to make the loss smaller. `step()` moves them. `loss.item()` is the loss as a plain number, kept for the picture."),
    W("Score it and draw the loss", "net.py",
      "Score it on the training texts and on the test texts. The gap between the two tells you if it learned the pattern or the texts. As for the word filter, also count the spam caught and the false alarms: accuracy alone can hide them.",
      "Nine more lines in colour. The tab shows no white dot.",
      '''
with torch.no_grad():
    train_guess = (model(train_x).squeeze(1) > 0).float()
    test_guess = (model(test_x).squeeze(1) > 0).float()
train_right = (train_guess == train_y).float().mean().item() * 100
test_right = (test_guess == test_y).float().mean().item() * 100
caught = int(((test_guess == 1) & (test_y == 1)).sum())
false_alarms = int(((test_guess == 1) & (test_y == 0)).sum())
print(f"Network: {train_right:.1f}% right on the training texts, {test_right:.1f}% on the test texts")
print(f"Spam caught: {caught} of {int(test_y.sum())}")
print(f"Normal messages flagged as spam: {false_alarms}")
plt.plot(losses)
plt.xlabel("epoch")
plt.ylabel("loss")
plt.savefig("net_loss.png")
json.dump({"net_accuracy": round(test_right, 1)}, open("net.json", "w"))
''',
      "`torch.no_grad()` scores without training. An output above 0 means spam, so `> 0` gives each message a guess of 1 or 0. `== train_y` is True where the guess is right, and the mean is the share right. `&` means both, as in nb.py. The picture shows the loss, epoch by epoch."),
    R("Train the network", "net.py",
      "Compare with word counting on the same test messages: 98.4% right, 149 spam caught, 7 false alarms.",
      ex("net"), "net_loss.png",
      look="The loss falls fast in the first epochs, then flattens: it has learned most of what it can.",
      guess=("Word counting got 98.4%. What will your neural network get on the same test messages?", ["Much better: about 99.9%", "About the same: about 98%", "Much worse: about 90%"], 1, ex("net_guess", "")),
      recall=("What are the four lines of every training step, in order?", ["fit, predict, score, save", "zero_grad, loss, backward, step", "load, clean, split, train"], 1, "Clear the old directions, measure the loss, find the new directions, move the weights.")),
    C("Train ten times longer", "net.py",
      "An experiment: 300 epochs instead of 30. Does more training make a better filter?",
      "The for line now says 300. The tab shows no white dot.",
      "for epoch in range(30):", "for epoch in range(300):"),
    R("Train it longer", "net.py",
      "Look at both numbers on the Network line, and at the gap between them. Then the spam caught and the false alarms.",
      ex("net300"), "net_loss.png",
      guess=("300 epochs instead of 30. What happens to the score on the test texts?", ["It goes up a lot", "It stays about the same, while the training score gets near 100%", "It falls to 87%"], 1, ex("net300_guess", "")),
      recall=("A model is near 100% right on its training data, and no better on the test. What happened?", ["It is a perfect model", "It learned the training data by heart, not more of the pattern", "The test data is wrong"], 1, "More training made it learn the training texts by heart. The test is the honest score.")),
]}

m9 = {"title": "Do it again on new data: game reviews", "goal": "By the end of this part you will have used every idea of this course on new text, with less help: 2,996 reviews of a video game, good or bad, from 58.2% for the baseline to 89.7% for word counting, and the words that made players angry.", "steps": [
    F("Find the reviews on TidyTuesday", "reviews.py",
      "TidyTuesday is a free project on GitHub that shares a new real dataset every week, with notes on each column. The reviews are in the week of 5 May 2020. Find that week's folder, read its readme for the columns of user_reviews.tsv, then open user_reviews.tsv's Raw view and copy its address.",
      "On the way, the folder of the week: readme.md, user_reviews.tsv, critic.tsv and more. The readme says user_reviews.tsv has grade (0 to 10), user_name, text and date. At the end, a page of plain text, starting with grade, user_name, text and date. Copy its address.",
      r"rfordatascience/tidytuesday/(refs/heads/)?main/data/2020/2020-05-05",
      open="https://github.com/rfordatascience/tidytuesday", link=REVIEWS,
      think="Open the data folder, then 2020, then 2020-05-05.",
      search="tidytuesday animal crossing"),
    W("Load and clean the reviews", "reviews.py",
      "New data: player reviews of Animal Crossing: New Horizons, each with a grade from 0 to 10. A grade of 5 or more is a good review. The url is the Raw link you just copied. You did each of these steps before, on the messages.",
      "Fourteen lines in colour, with words and numbers in place of the ___. The tab of reviews.py shows no white dot.",
      f'''
import json
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.metrics import accuracy_score

url = "{REVIEWS}"
df = pd.read_csv(url, sep="\\t")
df = df.drop_duplicates("text")
df["text"] = df["text"].str.replace("Expand$", "", regex=True)
df["good"] = (df["grade"] >= 5).astype(int)
print(f"{{len(df)}} reviews, {{df['good'].mean() * 100:.1f}}% of them good")
df.to_csv("clean_reviews.csv", index=False)
''',
      "The reviews come from Metacritic, shared by the TidyTuesday project. Long reviews were cut off and end with the word \"Expand\", from the website's button: `str.replace(\"Expand$\", \"\")` takes it off the end (`$` means the end). The good column is 1 for a grade of 5 or more. Here you read the file straight from the web, with no saved copy: it is small and used once. clean_reviews.csv is the copy you keep.",
      blanks=f'''
import json
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.metrics import accuracy_score

url = "___"
df = pd.read_csv(url, sep="___")
df = df.___("text")
df["text"] = df["text"].str.replace("Expand$", "", regex=True)
df["good"] = (df["grade"] >= ___).astype(int)
print(f"{{len(df)}} reviews, {{df['good'].mean() * 100:.1f}}% of them good")
df.to_csv("clean_reviews.csv", index=False)
''',
      think="Paste the Raw link you copied. Then: what is between the columns of a .tsv file? Which method took out the messages in twice? And which grade is the lowest good one?"),
    R("Load the reviews", "reviews.py",
      "Look at the share of good reviews: is a good review the rare one here, or a bad one?",
      ex("rev_load"), "clean_reviews.csv"),
    W("Split, get a baseline, and train", "reviews.py",
      "The same three ideas as for spam: keep a test part, find the score to beat, and train a word counter.",
      "Eight more lines in colour, with words in place of the ___. The tab shows no white dot.",
      '''
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["good"])
baseline = max(test["good"].mean(), 1 - test["good"].mean()) * 100
print(f"Baseline, always the most common answer: {baseline:.1f}% right")
vec = CountVectorizer()
model = MultinomialNB()
model.fit(vec.fit_transform(train["text"]), train["good"])
accuracy = accuracy_score(test["good"], model.predict(vec.transform(test["text"]))) * 100
print(f"Word counting: {accuracy:.1f}% right")
''',
      "The baseline always says whichever answer is more common in the test. `max(share, 1 - share)` is how often that is right. The rest is the spam filter's code, on reviews.",
      blanks='''
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["___"])
baseline = max(test["good"].mean(), 1 - test["good"].mean()) * 100
print(f"Baseline, always the most common answer: {baseline:.1f}% right")
vec = CountVectorizer()
model = MultinomialNB()
model.___(vec.fit_transform(train["text"]), train["good"])
accuracy = accuracy_score(test["good"], model.predict(vec.___(test["text"]))) * 100
print(f"Word counting: {accuracy:.1f}% right")
''',
      think="Which column must have the same share in both parts? Which method learns? And on the test reviews, does the vectorizer learn new words, or only count?"),
    W("Find the words of angry players", "reviews.py",
      "The model learned which words mark a good and a bad review. Read them: they tell you why players were angry.",
      "Five more lines in colour, with a number in place of the ___. The tab shows no white dot.",
      '''
goodness = model.feature_log_prob_[1] - model.feature_log_prob_[0]
words = pd.Series(goodness, index=vec.get_feature_names_out()).sort_values()
print("Words of the bad reviews:", list(words.index[:12]))
print("Words of the good reviews:", list(words.index[-12:]))
json.dump({"reviews_accuracy": round(accuracy, 1), "baseline_accuracy": round(baseline, 1)}, open("reviews.json", "w"))
''',
      "As for spam: row 1 (good) minus row 0 (bad), for each word. The smallest numbers are the words of bad reviews.",
      blanks='''
goodness = model.feature_log_prob_[___] - model.feature_log_prob_[0]
words = pd.Series(goodness, index=vec.get_feature_names_out()).sort_values()
print("Words of the bad reviews:", list(words.index[:12]))
print("Words of the good reviews:", list(words.index[-12:]))
json.dump({"reviews_accuracy": round(accuracy, 1), "baseline_accuracy": round(baseline, 1)}, open("reviews.json", "w"))
''',
      think="good is 1 and bad is 0. Which row of feature_log_prob_ is the good reviews?"),
    R("Read the reviews like a model", "reviews.py",
      "Look at the scores, then read the words of the bad reviews: what were the players angry about?",
      ex("reviews"), "reviews.json",
      guess=("Which words do you think mark the bad reviews of this game?", ["Words about the game being boring, like slow and boring", "Words about money and sharing, like refund, greed and households", "Rude words"], 1, ex("reviews_guess", "")),
      recall=("What did you do again on the reviews, with less help?", ["Only the network", "Clean, split, baseline, train a word counter, and read what it learned", "Nothing new: it was the same data"], 1, "Every idea of the course, on new text. That is how you know you can do it on your own.")),
]}

# ---------- chapter 2: a fair test ----------

YOUTUBE = "https://raw.githubusercontent.com/christophM/interpretable-ml-book/refs/heads/master/data/TubeSpam.csv"
DIABETES = "https://raw.githubusercontent.com/plotly/datasets/refs/heads/master/diabetes.csv"

FAIR_A = '''
import json
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
fit, val = train_test_split(train, test_size=0.2, random_state=42, stratify=train["spam"])
print(f"{len(fit)} to learn from, {len(val)} to choose with, {len(test)} locked away for the test")
vec = CountVectorizer()
model = MultinomialNB()
model.fit(vec.fit_transform(fit["message"]), fit["spam"])
'''
FAIR_B = '''
val_chances = model.predict_proba(vec.transform(val["message"]))[:, 1]
rows = []
for line in [0.5, 0.9, 0.99, 0.999]:
    blocked = val_chances >= line
    rows.append({"line": line, "caught": (blocked & (val["spam"] == 1)).sum(), "false_alarms": (blocked & (val["spam"] == 0)).sum()})
lines = pd.DataFrame(rows)
print(f"On the {len(val)} messages to choose with ({val['spam'].sum()} spam):")
print(lines)
lines.to_csv("lines.csv", index=False)
'''
FAIR_C = '''
line = 0.9
blocked = model.predict_proba(vec.transform(test["message"]))[:, 1] >= line
caught = (blocked & (test["spam"] == 1)).sum()
false_alarms = (blocked & (test["spam"] == 0)).sum()
accuracy = (blocked == (test["spam"] == 1)).mean() * 100
print(f"The test, opened once, line at {line}: {caught} of {test['spam'].sum()} spam caught, false alarms: {false_alarms}, {accuracy:.1f}% right")
json.dump({"fair_accuracy": round(accuracy, 1)}, open("fair.json", "w"))
'''

m10 = {"title": "Was chapter 1 fair?", "goal": "By the end of this part you will have chosen the filter's line on messages kept back for choosing, then opened the test once: 140 of 163 spam caught, and 1 false alarm, not the 0 that chapter 1 promised.", "steps": [
    W("Keep a part back for choosing", "fair.py",
      "In chapter 1 you tried the line at 0.5 and at 0.99 on the test messages, and kept the one that looked best. That is a choice made with the test: its score is no longer a test. The fix: cut the training messages in two, one part to learn from and one part to choose with. The test stays locked away until the very end.",
      "Thirteen lines in colour, with a word in place of the ___. The tab of fair.py shows no white dot.",
      FAIR_A,
      "The first split is the same as in chapter 1, so the test messages are the same 1,293. The second split cuts only the training messages: 80% to learn from (`fit`) and 20% to choose with (`val`, short for validation). The filter learns from `fit` only.",
      blanks=FAIR_A.replace('fit, val = train_test_split(train,', 'fit, val = train_test_split(___,'),
      think="Which part do you cut in two: the training messages, or the test? The test must stay locked away.", search="validation set machine learning"),
    W("Try four lines on the choosing part", "fair.py",
      "Now you try each line on the messages to choose with, not on the test. For each line: how much spam it catches, and how many normal messages it blocks.",
      "Ten more lines in colour. The tab shows no white dot.",
      FAIR_B,
      "`val_chances` is the filter's chance of spam for each message to choose with. For each line, `blocked` is True for each message it would block. Each row of `rows` is one line and its two counts, and `pd.DataFrame(rows)` makes them a table. It is saved as lines.csv."),
    R("Choose the line", "fair.py",
      "Read the table. A good line catches a lot of spam and blocks no normal message.",
      ex("fair_lines"), "lines.csv",
      guess=("On the messages to choose with, which is the lowest line that blocks no normal message?", ["0.5", "0.9", "0.99"], 1, ex("fair_lines_guess", ""))),
    W("Open the test once", "fair.py",
      "The choice is made: the lowest line with no false alarm is 0.9. Now, and only now, you open the test. You open it once, and you keep whatever it says.",
      "Seven more lines in colour, with a number in place of the ___. The tab shows no white dot.",
      FAIR_C,
      "The same counts as in chapter 1, on the test messages, with the line you chose. `blocked == (test[\"spam\"] == 1)` is True where the filter is right: it blocks spam, or lets a normal message through. The mean is the share right.",
      blanks=FAIR_C.replace("line = 0.9", "line = ___"),
      think="Which line did the choosing part pick: the lowest one with no false alarms?"),
    R("Open the test once", "fair.py",
      "Compare with chapter 1, which said: line at 0.99, 138 caught, 0 false alarms.",
      ex("fair"), "fair.json",
      guess=("Chapter 1 promised 0 false alarms. Now the line was chosen without the test. What will the test show?", ["0 false alarms, the same", "1 false alarm: a little worse, and honest", "Many false alarms"], 1, ex("fair_guess", "")),
      recall=("Why must you choose the line without the test messages?", ["The test messages are too few", "If you choose with the test, the test only shows how well you chose, not how the filter does on new messages", "The line must always be 0.5"], 1, "Each choice made by looking at the test makes its score look better than it will be on new texts. Choose on a validation part, then open the test once.")),
]}

LUCK = '''
import json
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
luck = []
for seed in range(20):
    train, test = train_test_split(df, test_size=0.25, random_state=seed, stratify=df["spam"])
    model = make_pipeline(CountVectorizer(), MultinomialNB())
    model.fit(train["message"], train["spam"])
    luck.append(model.score(test["message"], test["spam"]) * 100)
print(f"20 shuffles: from {min(luck):.1f}% to {max(luck):.1f}% right")
pd.Series(luck).plot.hist(bins=10, title="One filter, 20 shuffles")
plt.xlabel("% right on the test")
plt.savefig("luck.png")
'''
FOLDS = '''
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
words = make_pipeline(CountVectorizer(), MultinomialNB())
scores = cross_val_score(words, train["message"], train["spam"], cv=folds) * 100
print("Words, 5 folds:", scores.round(1))
print(f"Words: {scores.mean():.1f}% ± {scores.std():.1f}")
json.dump({"cv_words_accuracy": round(scores.mean(), 1)}, open("cv.json", "w"))
'''
PIECES_CV = '''
pieces = make_pipeline(CountVectorizer(analyzer="char_wb", ngram_range=(2, 4)), MultinomialNB())
p = cross_val_score(pieces, train["message"], train["spam"], cv=folds) * 100
print("Pieces, 5 folds:", p.round(1))
print(f"Pieces: {p.mean():.1f}% ± {p.std():.1f}")
json.dump({"cv_words_accuracy": round(scores.mean(), 1), "cv_pieces_accuracy": round(p.mean(), 1)}, open("cv.json", "w"))
'''

m11 = {"title": "One split is luck", "goal": "By the end of this part you will have seen one filter score from 98.0% to 99.1% on 20 shuffles, and you will have a score that luck can't move much: cross-validation, 98.3% ± 0.3 for words and 98.7% ± 0.1 for pieces.", "steps": [
    W("Shuffle 20 times", "cv.py",
      "Every score so far came from one shuffle: random_state=42. Another shuffle puts other messages in the test. Does the score change? Train the same filter on 20 shuffles and keep each score.",
      "Twenty-one lines in colour, with a word in place of the ___. The tab of cv.py shows no white dot.",
      LUCK,
      "`make_pipeline` joins the vectorizer and the model into one: `fit` learns the words and trains the model, and `score` counts the words and scores. This keeps the two steps together, so the words always come from the training part. The loop gives `random_state` a new number each time, so each shuffle is different. `.plot.hist` draws how many scores fell in each range.",
      blanks=LUCK.replace("random_state=seed, stratify", "random_state=___, stratify"),
      think="Each shuffle needs its own number. Which name in the loop is a new number each time?", search="sklearn make_pipeline"),
    R("Shuffle 20 times", "cv.py",
      "Read the lowest and the highest score, then open the picture.",
      ex("luck"), "luck.png",
      look=ex("luck_look", "Each bar is how many of the 20 shuffles gave a score in that range. The bars spread over about one point."),
      guess=("The same filter, trained on 20 different shuffles. How far apart are its lowest and highest scores?", ["The same every time", "About 1 point", "About 10 points"], 1, ex("luck_guess", ""))),
    F("Read the docs for cross_val_score", "cv.py",
      "Every tool you use has a docs page, and reading it is how you learn a new one on your own. Next you use scikit-learn's cross_val_score. Find its page on scikit-learn.org with the search box, and read the top: what it takes, and what it gives back.",
      "The page for sklearn.model_selection.cross_val_score: a one-line summary, then its parameters (estimator, X, y, cv…), then Returns: scores, an array of the score of each run.",
      r"scikit-learn\.org/.*generated/sklearn\.model_selection\.cross_val_score",
      open="https://scikit-learn.org/stable/", link="https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.cross_val_score.html",
      point={"text": "Search"},
      think="Click the search box at the top of scikit-learn.org, type cross_val_score, and pick the result named sklearn.model_selection.cross_val_score.",
      search="sklearn cross_val_score",
      recall=("On its docs page, what does cross_val_score give back?", ["One score: the best fold", "An array: the score of each fold", "The trained model"], 1, "Returns: scores, one per fold. That is why your code takes its .mean() and .std(). The Returns part of a docs page tells you what you get.")),
    W("Five folds: every message is tested once", "cv.py",
      "Cross-validation takes luck out: cut the training messages into 5 parts, called folds. Train on 4, test on the fifth, 5 times, so each fold is the test once. The mean of the 5 scores is steadier than one split, and the spread says how much luck there is. The test messages stay locked away.",
      "Seven more lines in colour, with a number in place of the ___. The tab shows no white dot.",
      FOLDS,
      "`StratifiedKFold(n_splits=5)` cuts the messages into 5 folds, each with the same share of spam. `cross_val_score` trains and scores the pipeline once per fold and gives the 5 scores. `.mean()` is their average, `.std()` is how far they spread: the ± after the score.",
      blanks=FOLDS.replace("n_splits=5", "n_splits=___"),
      think="How many folds does the text above say to cut the training messages into?", search="sklearn cross_val_score StratifiedKFold"),
    R("Cross-validate the word filter", "cv.py",
      "Read the 5 fold scores, then the mean and the ± after it.",
      ex("cv_words"), "cv.json",
      recall=("What does cross-validation give you that one split doesn't?", ["A higher score", "Every message is tested once, so the mean depends less on luck, and the spread shows how much luck there is", "It trains faster"], 1, "One split is one draw. Five folds are five draws, and their mean and spread tell you more than any one of them.")),
    W("Compare pieces, fairly", "cv.py",
      "In chapter 1, counting pieces of words scored 98.7% and words 98.4% on one split. Is the gap real, or luck? Cross-validate the pieces filter on the same folds.",
      "Five more lines in colour. The tab shows no white dot.",
      PIECES_CV,
      "The same folds and the same training messages, so the two filters meet the same tests. The last line saves both means to cv.json."),
    R("Compare pieces, fairly", "cv.py",
      "Compare both lines of ± numbers.",
      ex("cv_pieces"), "cv.json",
      guess=("Pieces beat words by 0.3 points on one split. With 5 folds, what do you think?", ["Words win: it was luck", "Pieces still win, by about the same, in 4 of 5 folds", "They come out exactly the same"], 1, ex("cv_pieces_guess", ""))),
]}

FETCH_YT = f'''
import pandas as pd

url = "{YOUTUBE}"
print("Downloading the comments...")
df = pd.read_csv(url)
df = df.rename(columns={{"CONTENT": "message", "CLASS": "spam"}})[["message", "spam"]]
print(f"Empty comments: {{df['message'].isna().sum()}}")
df = df.dropna()
df.to_csv("youtube.csv", index=False)
print(f"Saved {{len(df)}} comments, {{df['spam'].mean() * 100:.1f}}% of them spam")
'''
YT_A = '''
import json
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
yt = pd.read_csv("youtube.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
model = make_pipeline(CountVectorizer(), MultinomialNB())
model.fit(train["message"], train["spam"])
for name, part in [("Text messages", test), ("YouTube comments", yt)]:
    guesses = model.predict(part["message"])
    caught = ((guesses == 1) & (part["spam"] == 1)).sum()
    print(f"{name}: {(guesses == part['spam']).mean() * 100:.1f}% right, {caught} of {part['spam'].sum()} spam caught")
missed = yt[(yt["spam"] == 1) & (model.predict(yt["message"]) == 0)]
asks = missed[missed["message"].str.contains("subscribe", case=False)]
print(f"Of the {len(missed)} spam comments it let through, {len(asks)} ask you to subscribe:")
for text in asks["message"].head(4):
    print(" -", text[:80])
first = (model.predict(yt["message"]) == yt["spam"]).mean() * 100
json.dump({"youtube_accuracy": round(first, 1)}, open("youtube.json", "w"))
'''
YT_B = '''
yt_learn, yt_test = train_test_split(yt, test_size=0.5, random_state=42, stratify=yt["spam"])
both = pd.concat([train, yt_learn])
model.fit(both["message"], both["spam"])
guesses = model.predict(yt_test["message"])
taught = (guesses == yt_test["spam"]).mean() * 100
print(f"After {len(yt_learn)} comments: {taught:.1f}% right on the other {len(yt_test)}, {((guesses == 1) & (yt_test['spam'] == 1)).sum()} of {yt_test['spam'].sum()} spam caught")
print(f"Text messages now: {model.score(test['message'], test['spam']) * 100:.1f}% right")
json.dump({"youtube_accuracy": round(first, 1), "youtube_taught_accuracy": round(taught, 1)}, open("youtube.json", "w"))
'''

m12 = {"title": "Spam from a new place", "goal": "By the end of this part you will have tested your filter on 1,954 real YouTube comments: 59.8% right, with 254 of 1,005 spam caught. Then you will have taught it the new place: 89.8% right on comments it never saw.", "steps": [
    F("Find spam from another place", "fetch_youtube.py",
      "Every score so far was on text messages. Real spam comes from many places: find a spam dataset from somewhere else on UCI. The YouTube Spam Collection has comments on 5 popular music videos, each marked spam or not.",
      "The YouTube Spam Collection page: 1956 instances (comments) from 5 videos, made by researchers in Brazil, with a CC BY 4.0 licence.",
      r"archive\.ics\.uci\.edu/dataset/380", open="https://archive.ics.uci.edu/", link="https://archive.ics.uci.edu/dataset/380/youtube+spam+collection",
      think="Search UCI for youtube.",
      search="UCI YouTube Spam Collection"),
    F("Find a copy pandas can read", "fetch_youtube.py",
      "UCI gives a .zip again, with 5 files, one per video. Christoph Molnar's book Interpretable Machine Learning keeps all 5 in one file, TubeSpam.csv, in its GitHub folder. Open it and copy its Raw link, as you did for the messages.",
      "A page of plain text, starting with COMMENT_ID,AUTHOR,DATE,CONTENT,CLASS. Copy its address.",
      r"raw\.githubusercontent\.com/christophM/interpretable-ml-book/(refs/heads/)?master/data/TubeSpam\.csv",
      open="https://github.com/christophM/interpretable-ml-book/tree/master/data", link=YOUTUBE,
      think="Click TubeSpam.csv, then Raw, then copy the address.",
      search="github raw file link"),
    W("Write the download script", "fetch_youtube.py",
      "New data: 1,956 comments, each marked spam or not. The url is the Raw link you just copied.",
      "Ten lines in colour, with your link in place of the ___. The tab of fetch_youtube.py shows no white dot.",
      FETCH_YT,
      "The file has 5 columns: an id, the author, the date, the comment (CONTENT) and the label (CLASS: 1 for spam, 0 for not). `rename` gives the two you need the same names as your messages, message and spam, and `[[\"message\", \"spam\"]]` keeps only those two. `isna()` is True where a comment is empty, and `dropna()` takes those rows out: a filter can't read an empty comment. The UCI page said 1956: the 2 empty ones are why you will have 1954."
      , blanks=FETCH_YT.replace(f'url = "{YOUTUBE}"', 'url = "___"'), think="Paste the Raw link you copied (⌘V) between the quotes."),
    R("Download the comments", "fetch_youtube.py",
      "Now the comments are in your folder as youtube.csv.",
      ex("fetch_youtube"), "youtube.csv"),
    W("Test the filter on YouTube", "youtube.py",
      "Your filter learned from text messages. Train it as before, then score it on the test messages and on every YouTube comment. It has never seen one.",
      "Twenty-four lines in colour, with a word in place of the ___. The tab of youtube.py shows no white dot.",
      YT_A,
      "The loop scores the same filter on two parts: the test messages, and all the YouTube comments (`yt`). `str.contains(\"subscribe\", case=False)` keeps the comments with that word in them, in any case. `text[:80]` prints only the first 80 characters of each.",
      blanks=YT_A.replace('("YouTube comments", yt)]', '("YouTube comments", ___)]'),
      think="Which table holds the YouTube comments: df, yt or test?"),
    R("Test the filter on YouTube", "youtube.py",
      "Compare the two lines, then read the spam it let through.",
      ex("youtube"), "youtube.json",
      guess=("Your filter gets 98.4% on text messages. On YouTube comments, what will it get?", ["About 98%: spam is spam", "About 90%", "About 60%: it lets most of the spam through"], 2, ex("youtube_guess", ""))),
    W("Teach it the new place", "youtube.py",
      "The fix for a new place is data from it. Give the filter half the comments to learn from, with the text messages, and test it on the other half: comments it has never seen.",
      "Seven more lines in colour, with a word in place of the ___. The tab shows no white dot.",
      YT_B,
      "The comments are cut in two, half to learn from and half to test. `pd.concat([train, yt_learn])` puts the training messages and the comments to learn from in one table, and the filter learns from both. The last print checks the text messages again: learning a new place should not break the old one.",
      blanks=YT_B.replace("both = pd.concat([train, yt_learn])", "both = pd.concat([train, ___])"),
      think="Which half of the comments does the filter learn from: yt_learn or yt_test?"),
    R("Teach it the new place", "youtube.py",
      "Read the new YouTube score, then check the text messages.",
      ex("youtube_taught"), "youtube.json",
      guess=("The filter now learns from 977 comments too. On the other 977, what will it get?", ["About 60%, the same", "About 90%", "100%"], 1, ex("youtube_taught_guess", "")),
      recall=("Your filter is 98% right on texts and about 60% on YouTube comments. Why?", ["It is broken", "It learned spam texts; spam comments look different, so its score holds only for data like its training data", "YouTube comments are too short"], 1, "This is called a data shift: new data that looks different from the training data. A test score is a promise only about data like the test. The fix is data from the new place.")),
]}

CARD = '''
import json

baseline = json.load(open("baseline.json"))
fair = json.load(open("fair.json"))
cv = json.load(open("cv.json"))
yt = json.load(open("youtube.json"))
rows = [
    ("Never say spam (chapter 1)", baseline["baseline_accuracy"]),
    ("Words, cross-validation", cv["cv_words_accuracy"]),
    ("Pieces, cross-validation", cv["cv_pieces_accuracy"]),
    ("Words, the test opened once, line at 0.9", fair["fair_accuracy"]),
    ("Words, on YouTube comments", yt["youtube_accuracy"]),
    ("Words, after learning from YouTube", yt["youtube_taught_accuracy"]),
]
with open("score_card.md", "w") as f:
    f.write("| What | % right |\\n|---|---|\\n")
    for what, score in rows:
        f.write(f"| {what} | {score} |\\n")
print(open("score_card.md").read())
'''

m13 = {"title": "Your honest score card", "goal": "By the end of this part you will have score_card.md: every honest score of this chapter in one table, read from the files your scripts saved.", "steps": [
    W("Write the score card", "score_card.py",
      "Each script saved its scores in a .json file. One table puts them side by side, with what each number means. It is written in Markdown, the format of README files on GitHub.",
      "Twenty-one lines in colour, with a word in place of the ___. The tab of score_card.py shows no white dot.",
      CARD,
      "`json.load` reads each saved file back as a dictionary. `rows` is a list of pairs: what was measured, and its score. A Markdown table is lines of cells between | signs, with a |---| line under the header. `\\n` ends each line.",
      blanks=CARD.replace('cv = json.load(open("cv.json"))', 'cv = json.load(open("___"))'),
      think="Which file did cv.py save its two cross-validation scores in?"),
    R("Make the score card", "score_card.py",
      "Read the table from top to bottom: it is the story of this chapter.",
      ex("card"), "score_card.md",
      recall=("Which score best tells a stranger how your filter does on new text messages?", ["The highest score you saw", "Cross-validation, with its ±, and the test opened once", "The training score"], 1, "Cross-validation shows the score and its luck; the test opened once checks it. And the YouTube line says where the promise stops.")),
]}

DIAB_A = f'''
import json
import pandas as pd
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold
from sklearn.naive_bayes import GaussianNB

df = pd.read_csv("{DIABETES}")
df.to_csv("diabetes.csv", index=False)
print(f"{{len(df)}} women, {{df['Outcome'].mean() * 100:.1f}}% with diabetes")
X = df.drop(columns="Outcome")
y = df["Outcome"]
train_X, test_X, train_y, test_y = train_test_split(X, y, test_size=0.25, random_state=42, stratify=y)
print(f"Never say diabetes: {{(1 - test_y.mean()) * 100:.1f}}% right")
model = GaussianNB()
model.fit(train_X, train_y)
print(f"One split: {{model.score(test_X, test_y) * 100:.1f}}% right")
'''
DIAB_B = '''
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
scores = cross_val_score(GaussianNB(), train_X, train_y, cv=folds) * 100
print("5 folds:", scores.round(1))
print(f"Cross-validation: {scores.mean():.1f}% ± {scores.std():.1f}")
json.dump({"diabetes_cv_accuracy": round(scores.mean(), 1)}, open("diabetes.json", "w"))
'''

m14 = {"title": "Do it again on new data: diabetes", "goal": "By the end of this part you will have used this chapter's ideas on numbers, not text, with less help: 768 women, a one-split score of 71.4%, and a cross-validation score of 76.2% ± 2.3. With small data, luck matters much more.", "steps": [
    F("Find the diabetes data", "diabetes.py",
      "Not every dataset has a home page today. This one's first home, at UCI, was taken down years ago, and copies live on GitHub. Plotly, a charting company, keeps it in its folder of free datasets: find diabetes.csv there and copy its Raw link. A copy is only as good as the page that explains it, so read the columns before you use it.",
      "A page of plain text, starting with Pregnancies,Glucose,BloodPressure,SkinThickness,Insulin,BMI,DiabetesPedigreeFunction,Age,Outcome. Copy its address.",
      r"raw\.githubusercontent\.com/plotly/datasets/(refs/heads/)?master/diabetes\.csv",
      open="https://github.com/plotly/datasets", link=DIABETES,
      search="pima indians diabetes dataset columns"),
    W("Load the women's health data", "diabetes.py",
      "New data: 768 women from a long US health study, all 21 or older, with their blood sugar (Glucose), weight for their height (BMI), age and more, and whether they got diabetes (Outcome: 1 or 0). The columns are numbers, not words. You did each of these steps before.",
      "Sixteen lines in colour, with words in place of the ___. The tab of diabetes.py shows no white dot.",
      DIAB_A,
      "`df.drop(columns=\"Outcome\")` keeps every column but the answer: these are the inputs, `X`. `y` is the answer. `GaussianNB` is Naive Bayes for numbers: for each column, it learns the usual values of women with and without diabetes. One problem is left alone here: a 0 in some columns, like BloodPressure, means the value is missing.",
      blanks=DIAB_A.replace(f'pd.read_csv("{DIABETES}")', 'pd.read_csv("___")').replace("stratify=y)", "stratify=___)").replace("model.fit(train_X, train_y)", "model.___(train_X, train_y)"),
      think="Paste the Raw link you copied. Which name holds the answers, so both parts get the same share of diabetes? And which method learns?"),
    R("Load the women's health data", "diabetes.py",
      "Compare the one-split score with saying no every time.",
      ex("diabetes"), "diabetes.csv"),
    W("Cross-validate it", "diabetes.py",
      "One split of 768 women is a small test. Cross-validate on the training part, as you did for spam.",
      "Five more lines in colour, with a number in place of the ___. The tab shows no white dot.",
      DIAB_B,
      "The same as cv.py, with the women in place of the messages.",
      blanks=DIAB_B.replace("n_splits=5", "n_splits=___"),
      think="How many folds did you use for spam?"),
    R("Cross-validate it", "diabetes.py",
      "Compare the 5 fold scores with spam's, which were all within 1 point.",
      ex("diabetes_cv"), "diabetes.json",
      guess=("Spam's 5 folds were all within 1 point. With 768 women, how far apart will the folds be?", ["Within 1 point too", "About 6 points", "About 30 points"], 1, ex("diabetes_cv_guess", "")),
      recall=("Why do the diabetes folds spread more than the spam folds?", ["Numbers are harder than words", "Each fold has only about 115 women, so a few of them change its score a lot", "GaussianNB is random"], 1, "The smaller the data, the more each split is luck. That is when cross-validation matters most.")),
]}

# ---------- chapter 3: better models ----------

MODELS_A = '''
import json
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold
from sklearn.naive_bayes import MultinomialNB
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

def cv(pipeline, name):
    scores = cross_val_score(pipeline, train["message"], train["spam"], cv=folds) * 100
    print(f"{name}: {scores.mean():.1f}% ± {scores.std():.1f}")
    return round(scores.mean(), 1)
'''
MODELS_B = '''
nb = cv(make_pipeline(CountVectorizer(), MultinomialNB()), "Counts + Naive Bayes")
lr = cv(make_pipeline(CountVectorizer(), LogisticRegression(max_iter=1000)), "Counts + logistic regression")
model = make_pipeline(CountVectorizer(), LogisticRegression(max_iter=1000))
model.fit(train["message"], train["spam"])
weights = pd.Series(model[-1].coef_[0], index=model[0].get_feature_names_out()).sort_values()
print("Most spammy:", list(weights.index[-10:]))
print("Most normal:", list(weights.index[:10]))
json.dump({"nb_cv_accuracy": nb, "logreg_cv_accuracy": lr}, open("models.json", "w"))
'''
MODELS_C = '''
tfidf = cv(make_pipeline(TfidfVectorizer(), LogisticRegression(max_iter=1000)), "TF-IDF + logistic regression")
json.dump({"nb_cv_accuracy": nb, "logreg_cv_accuracy": lr, "tfidf_logreg_cv_accuracy": tfidf}, open("models.json", "w"))
'''

m15 = {"title": "A second model", "goal": "By the end of this part you will have trained logistic regression, read the words it weighs, and seen that a new model isn't better by default: 97.9% against Naive Bayes's 98.3%, and 96.3% with TF-IDF.", "steps": [
    W("A helper that cross-validates", "models.py",
      "This chapter tries many filters, and each one gets the same fair test: 5 folds on the training messages. A function writes that test once, and each filter calls it in one line.",
      "Eighteen lines in colour, with a word in place of the ___. The tab of models.py shows no white dot.",
      MODELS_A,
      "`def cv(pipeline, name):` makes a function: a block of code with a name, run each time you call it. `pipeline` and `name` are what you give it. It cross-validates the pipeline, prints the mean and spread, and `return` gives the mean back to the line that called it.",
      blanks=MODELS_A.replace('train["spam"], cv=folds) * 100', 'train["spam"], cv=___) * 100'),
      think="Which name holds the 5 folds, made on the line above the function?", search="python def function return"),
    W("Train logistic regression", "models.py",
      "Logistic regression is the model most often used for a yes-or-no answer. It learns one weight for each word: a big weight pushes towards spam, a negative one towards normal. It adds up the weights of a message's words and turns the sum into a chance from 0 to 1.",
      "Eight more lines in colour, with a word in place of the ___. The tab shows no white dot.",
      MODELS_B,
      "Each `cv(...)` line cross-validates one pipeline and keeps its mean. `max_iter=1000` lets the model take more steps to find its weights. `model[-1]` is the last part of the pipeline, the model, and `.coef_[0]` holds its weight for each word. `model[0]` is the vectorizer, and its words name the weights.",
      blanks=MODELS_B.replace('model.fit(train["message"], train["spam"])', 'model.___(train["message"], train["spam"])'),
      think="Which method makes a model learn from the training messages?", search="sklearn LogisticRegression coef_"),
    R("Compare it with Naive Bayes", "models.py",
      "Compare the two scores, with their ±. Then read the words it weighs most.",
      ex("models"), "models.json",
      guess=("Logistic regression is used much more than Naive Bayes in real work. On the same folds, what will it score?", ["Higher: about 99%", "About the same, or a little lower", "Much lower: about 90%"], 1, ex("models_guess", ""))),
    W("Try TF-IDF: words that matter", "models.py",
      "A word like \"the\" is in almost every message and tells little. TF-IDF counts each word, then makes the count smaller for words that are in many messages, and bigger for words that are rare. It is the usual way to turn text into numbers for logistic regression.",
      "Two more lines in colour, with a word in place of the ___. The tab shows no white dot.",
      MODELS_C,
      "`TfidfVectorizer` works like `CountVectorizer`, but each number is a weight: how often the word is in this message (TF, term frequency), times how rare it is across all messages (IDF, inverse document frequency).",
      blanks=MODELS_C.replace("make_pipeline(TfidfVectorizer(),", "make_pipeline(___(),"),
      think="Which vectorizer did you import on the third line, besides CountVectorizer?", search="sklearn TfidfVectorizer"),
    R("Try TF-IDF", "models.py",
      "Compare the new line with the two before.",
      ex("tfidf"), "models.json",
      guess=("TF-IDF is meant to help. With logistic regression, what will it score?", ["Higher than 97.9%", "Lower: about 96%", "Exactly the same"], 1, ex("tfidf_guess", "")),
      recall=("A new model, or a new way to turn text into numbers, scored lower. What does that tell you?", ["The new idea is bad", "A new idea isn't better by default: you only know after a fair test, and it may need its own settings", "Cross-validation is broken"], 1, "Every model has settings. Logistic regression has one that holds it back here, and you tune it next.")),
]}

TUNE = '''
import json
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.model_selection import train_test_split, GridSearchCV, StratifiedKFold
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
pipeline = make_pipeline(TfidfVectorizer(), LogisticRegression(max_iter=1000))
search = GridSearchCV(pipeline, {"logisticregression__C": [0.1, 1, 10, 100]}, cv=folds)
search.fit(train["message"], train["spam"])
for c, score in zip(search.cv_results_["param_logisticregression__C"], search.cv_results_["mean_test_score"]):
    print(f"C = {c}: {score * 100:.1f}%")
print("Best:", search.best_params_, f"{search.best_score_ * 100:.1f}%")
json.dump({"tuned_logreg_cv_accuracy": round(search.best_score_ * 100, 1)}, open("tune.json", "w"))
'''

m16 = {"title": "The model's knob", "goal": "By the end of this part you will have tuned logistic regression's one setting, C, with cross-validation: from 96.3% at the usual C=1 to 98.4% at C=100, chosen without the test.", "steps": [
    F("Read the docs for LogisticRegression", "tune.py",
      "Logistic regression scored lower than you hoped. Its docs page lists every setting it has, each with what it does and its usual value. Find the page, and read the one called C.",
      "The page for sklearn.linear_model.LogisticRegression. Under Parameters, C: \"Inverse of regularization strength\", a float, 1.0 by default: smaller values specify stronger regularization.",
      r"scikit-learn\.org/.*generated/sklearn\.linear_model\.LogisticRegression", open="https://scikit-learn.org/stable/", link="https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.LogisticRegression.html",
      think="Search scikit-learn.org for LogisticRegression. On its page, scroll to Parameters and find C.",
      search="sklearn LogisticRegression C",
      recall=("The docs say a smaller C means stronger regularization. What does that do to the model?", ["It makes it freer to follow the training data", "It keeps its weights small: a simpler model", "It makes it train faster"], 1, "Regularization holds the weights back. Small C, strong hold: simpler. Big C, weak hold: freer. The docs said it in one line.")),
    W("Search for the best C", "tune.py",
      "Logistic regression has a setting called C. A small C tells it to keep its weights small and simple; a big C lets it follow the training messages more closely. The usual C=1 can be too simple for short texts. A grid search tries each C you list, with cross-validation, and keeps the best.",
      "Seventeen lines in colour, with a word in place of the ___. The tab of tune.py shows no white dot.",
      TUNE,
      "`GridSearchCV` takes a pipeline and the settings to try. `\"logisticregression__C\"` names the setting: the pipeline's part (logisticregression), two underscores, then the setting (C). `cv=folds` gives each C the same 5 folds. After `fit`, `cv_results_` holds each C's mean score, and `best_params_` the winner. The test is not used.",
      blanks=TUNE.replace('{"logisticregression__C": [0.1, 1, 10, 100]}, cv=folds)', '{"logisticregression__C": [0.1, 1, 10, 100]}, cv=___)'),
      think="Which name holds the 5 folds every filter is tested on?", search="sklearn GridSearchCV pipeline"),
    R("Search for the best C", "tune.py",
      "Read each C's score, from small to big.",
      ex("tune"), "tune.json",
      guess=("Which C will win: the one that keeps the model simplest, or the one that lets it follow the messages most?", ["C = 0.1, the simplest", "C = 1, the usual", "C = 100, the freest"], 2, ex("tune_guess", "")),
      recall=("Why is C chosen with cross-validation on the training messages, and not on the test?", ["It is faster", "Choosing C is a choice like the line in chapter 2: made with the test, the test score would be too good to be true", "The test has no labels"], 1, "Every choice is made without the test: the line, the model, its settings. The test is opened once, at the end.")),
]}

COMPARE_A = '''
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold
from sklearn.naive_bayes import MultinomialNB
from sklearn.linear_model import LogisticRegression
from sklearn.svm import LinearSVC
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
vectorizers = {
    "words": lambda: CountVectorizer(),
    "words, TF-IDF": lambda: TfidfVectorizer(),
    "pieces": lambda: CountVectorizer(analyzer="char_wb", ngram_range=(2, 4)),
    "pieces, TF-IDF": lambda: TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)),
}
models = {
    "Naive Bayes": lambda: MultinomialNB(),
    "logistic regression, C=100": lambda: LogisticRegression(C=100, max_iter=1000),
    "linear SVM": lambda: LinearSVC(max_iter=10000),
}
'''
COMPARE_B = '''
rows = []
for vec_name, make_vec in vectorizers.items():
    for model_name, make_model in models.items():
        scores = cross_val_score(make_pipeline(make_vec(), make_model()), train["message"], train["spam"], cv=folds) * 100
        rows.append({"text as": vec_name, "model": model_name, "cv %": round(scores.mean(), 1), "±": round(scores.std(), 1)})
results = pd.DataFrame(rows).sort_values("cv %", ascending=False)
print(results.to_string(index=False))
results.to_csv("results.csv", index=False)
'''

m17 = {"title": "Twelve filters, one fair table", "goal": "By the end of this part you will have results.csv: 4 ways to turn text into numbers times 3 models, each with its cross-validation score. The top three are within 0.1 points: pieces with TF-IDF and logistic regression, 99.0% ± 0.2, leads.", "steps": [
    W("List the ways and the models", "compare.py",
      "Real ML work compares many filters the same fair way, in one table. Here: 4 ways to turn text into numbers (words or pieces, counted or TF-IDF), and 3 models. The third is new: a linear SVM, which, like logistic regression, learns one weight per word, but draws the line between spam and normal as far from both as it can.",
      "Twenty-two lines in colour. The tab of compare.py shows no white dot.",
      COMPARE_A,
      "`vectorizers` and `models` are dictionaries: a name, then how to make it. `lambda: CountVectorizer()` is a tiny function that makes a new vectorizer each time it is called, so no two filters share one. `LinearSVC` is the linear SVM; `max_iter=10000` gives it enough steps to finish.",
      search="sklearn LinearSVC"),
    W("Test every pair", "compare.py",
      "Two loops, one inside the other: for each way, each model. 12 filters, each cross-validated on the same folds, in one table, best first.",
      "Eight more lines in colour, with a word in place of the ___. The tab shows no white dot.",
      COMPARE_B,
      "`.items()` gives each name with what it makes. `make_vec()` and `make_model()` call the tiny functions: a new vectorizer and a new model. `sort_values(\"cv %\", ascending=False)` puts the biggest first. `to_string(index=False)` prints the table without its row numbers.",
      blanks=COMPARE_B.replace('.sort_values("cv %", ascending=False)', '.sort_values("cv %", ascending=___)'),
      think="The best filter should come first: is the order ascending (smallest first)? True or False?"),
    R("Make the table", "compare.py",
      "It takes about 15 seconds: 12 filters, 5 folds each. Then read the table from the top, with the ± of each.",
      ex("compare"), "results.csv",
      guess=("Of the 12 filters, which do you think comes first?", ["Words, counted, with Naive Bayes: the simplest", "Pieces of words, with TF-IDF and a tuned model", "Words, TF-IDF, with Naive Bayes"], 1, ex("compare_guess", "")),
      recall=("The top three filters are within 0.1 points, each with a ± of 0.2 or 0.3. What can you say?", ["The first one is clearly the best", "They are tied: the gap is smaller than their luck, so any of them is a fair pick", "None of them works"], 1, "A gap smaller than the ± is not a real difference. Pick the top one, and say the others are as good.")),
]}

BEST = '''
import json
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.model_selection import train_test_split
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
best = make_pipeline(TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)), LogisticRegression(C=100, max_iter=1000))
best.fit(train["message"], train["spam"])
guesses = best.predict(test["message"])
accuracy = (guesses == test["spam"]).mean() * 100
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
false_alarms = ((guesses == 1) & (test["spam"] == 0)).sum()
print(f"The test, opened once: {accuracy:.1f}% right, {caught} of {test['spam'].sum()} spam caught, false alarms: {false_alarms}")
json.dump({"best_test_accuracy": round(accuracy, 1)}, open("best.json", "w"))
'''

m18 = {"title": "Open the test once", "goal": "By the end of this part you will have the honest score of the best filter: 98.8% on the test, 149 of 163 spam caught and 2 false alarms, against 7 for chapter 1's Naive Bayes.", "steps": [
    W("Train the winner on all the training messages", "best.py",
      "The table chose the filter without the test. Now train it on all the training messages, and open the test once.",
      "Sixteen lines in colour, with a number in place of the ___. The tab of best.py shows no white dot.",
      BEST,
      "The pipeline is the table's first row: pieces of 2 to 4 characters, weighed with TF-IDF, then logistic regression with the C the search chose. The counts at the end are the same as in chapter 1, so you can compare.",
      blanks=BEST.replace("LogisticRegression(C=100, max_iter=1000))", "LogisticRegression(C=___, max_iter=1000))"),
      think="Which C won the grid search?"),
    R("Open the test once", "best.py",
      "Compare with chapter 1's filter on the same test: 98.4% right, 149 caught, 7 false alarms.",
      ex("best"), "best.json",
      guess=("Cross-validation said 99.0% for this filter. On the test, opened once, what will it get?", ["About 99%, as cross-validation said", "About 90%", "100%"], 0, ex("best_guess", ""))),
]}

DIAB_MODELS = '''
import json
import pandas as pd
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold
from sklearn.naive_bayes import GaussianNB
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline

df = pd.read_csv("diabetes.csv")
X = df.drop(columns="Outcome")
y = df["Outcome"]
train_X, test_X, train_y, test_y = train_test_split(X, y, test_size=0.25, random_state=42, stratify=y)
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
print(X.describe().T[["min", "max"]])
for name, model in [("Naive Bayes", GaussianNB()), ("Logistic regression, scaled", make_pipeline(StandardScaler(), LogisticRegression()))]:
    scores = cross_val_score(model, train_X, train_y, cv=folds) * 100
    print(f"{name}: {scores.mean():.1f}% ± {scores.std():.1f}")
json.dump({"diabetes_logreg_cv_accuracy": round(scores.mean(), 1)}, open("diabetes_models.json", "w"))
'''

m19 = {"title": "Do it again on new data: diabetes, two models", "goal": "By the end of this part you will have compared two models on the 768 women's health data, with less help: Naive Bayes 76.2% ± 2.3, logistic regression 77.8% ± 1.6. A gap smaller than the luck: too close to call.", "steps": [
    W("Compare two models on numbers", "diabetes_models.py",
      "The diabetes data from chapter 2, saved as diabetes.csv: 768 women, with numbers like blood sugar (Glucose) and age, and whether they got diabetes. Logistic regression adds up a weight times each number, so a column in hundreds (Insulin) would drown one in ones (DiabetesPedigreeFunction). StandardScaler first puts every column on the same scale.",
      "Nineteen lines in colour, with words in place of the ___. The tab of diabetes_models.py shows no white dot.",
      DIAB_MODELS,
      "`X.describe().T[[\"min\", \"max\"]]` prints each column's smallest and biggest value, so you can see the different scales. `StandardScaler` shifts and stretches each column so its mean is 0 and most values are between -2 and 2. In the pipeline it learns its scale from the training folds only, like the vectorizer.",
      blanks=DIAB_MODELS.replace("make_pipeline(StandardScaler(), LogisticRegression())", "make_pipeline(___(), LogisticRegression())").replace("cross_val_score(model, train_X, train_y, cv=folds)", "cross_val_score(model, train_X, train_y, cv=___)"),
      think="Which tool did you import to put every column on the same scale? And which name holds the folds?"),
    R("Compare two models on numbers", "diabetes_models.py",
      "Read each column's min and max, then the two scores with their ±.",
      ex("diabetes_models"), "diabetes_models.json",
      guess=("Logistic regression gets 77.8% ± 1.6, Naive Bayes 76.2% ± 2.3. Is logistic regression better?", ["Yes, clearly: 1.6 points more", "Maybe: the gap is smaller than the luck, so you can't tell", "No: Naive Bayes is better"], 1, ex("diabetes_models_guess", "")),
      recall=("Why scale the columns before logistic regression?", ["It makes the data smaller", "It adds up weight times number, so without scaling a column in hundreds drowns one in ones", "Scaling removes the missing values"], 1, "Models that add up weighted numbers need the numbers on one scale. Naive Bayes looks at each column alone, so it doesn't need it.")),
]}

# ---------- chapter 4: error analysis ----------

MISTAKES = '''
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split, cross_val_predict, StratifiedKFold
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
best = make_pipeline(TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)), LogisticRegression(C=100, max_iter=1000))
guesses = cross_val_predict(best, train["message"], train["spam"], cv=folds)
mistakes = train[guesses != train["spam"]]
print(f"{len(mistakes)} mistakes on {len(train)} training messages")
print(f"Spam it missed: {(mistakes['spam'] == 1).sum()}")
print(f"False alarms: {(mistakes['spam'] == 0).sum()}")
mistakes.to_csv("mistakes.csv", index=False)
'''

m20 = {"title": "Every mistake, without the test", "goal": "By the end of this part you will have mistakes.csv: the best filter's 40 mistakes on the training messages, found with cross-validation, so the test stays locked. 37 of them are spam it missed.", "steps": [
    W("Find every mistake", "mistakes.py",
      "Chapter 3's best filter is 99.0% right. To make it better, you need its mistakes. But reading the test's mistakes and fixing them would be a choice made with the test. Cross-validation gives another way: each training message gets a guess from a filter that never saw it.",
      "Seventeen lines in colour, with a word in place of the ___. The tab of mistakes.py shows no white dot.",
      MISTAKES,
      "`cross_val_predict` trains on 4 folds and guesses the fifth, 5 times, so every training message gets one guess from a filter that didn't learn from it. `train[guesses != train[\"spam\"]]` keeps the rows where the guess is wrong. They are saved in mistakes.csv, to read and sort.",
      blanks=MISTAKES.replace("guesses = cross_val_predict(best,", "guesses = ___(best,"),
      think="Which function, imported on the fourth line, gives each message a guess from a filter that didn't see it?", search="sklearn cross_val_predict"),
    R("Find every mistake", "mistakes.py",
      "Read the three numbers: how many mistakes, and on which side.",
      ex("cv_mistakes"), "mistakes.csv",
      guess=("The filter makes 40 mistakes. Which kind do you think most of them are?", ["False alarms: normal messages it blocks", "Spam it misses", "About half and half"], 1, ex("mistakes_guess", ""))),
]}

KINDS = r'''
import pandas as pd

mistakes = pd.read_csv("mistakes.csv")
missed = mistakes[mistakes["spam"] == 1]
kinds = {
    "a web address": r"www|http|\.com|\.co\.uk|\.net",
    "a long number": r"\d{5,}",
    "a price": r"£|\d+p\b",
}
counts = {}
none = pd.Series(True, index=missed.index)
for kind, pattern in kinds.items():
    has = missed["message"].str.contains(pattern, case=False)
    counts[kind] = has.sum()
    none = none & ~has
counts["none of these"] = none.sum()
print(f"The {len(missed)} spam it missed have:")
print(pd.Series(counts))
print("Three with none of these:")
for text in missed[none & (missed["message"].str.len() > 60)]["message"].head(3):
    print(" -", text[:90])
pd.Series(counts).to_csv("kinds.csv")
'''

m21 = {"title": "Sort them into kinds", "goal": "By the end of this part you will have sorted the 37 missed spam into kinds with simple rules: 8 have a web address, 6 a long number, 6 a price, and 21, the biggest group, have none of these.", "steps": [
    W("Sort the missed spam", "kinds.py",
      "Reading 40 messages one by one tells you a lot, but you can't count that way. Sort them with simple rules: does a missed spam have a web address? A long number, like a phone number? A price? Then count each kind. The biggest kind is where a fix helps most.",
      "Twenty-three lines in colour, with a word in place of the ___. The tab of kinds.py shows no white dot.",
      KINDS,
      "Each rule is a pattern, a regular expression: `www|http` means www or http, `\\d{5,}` means 5 or more digits in a row, `\\.` is a real dot. The `r` before the quotes keeps the backslashes as they are. `str.contains(pattern, case=False)` is True for each message that matches. `~has` means \"doesn't have\", so `none` stays True only for messages that match no rule.",
      blanks=KINDS.replace('has = missed["message"].str.contains(pattern, case=False)', 'has = missed["message"].str.___(pattern, case=False)'),
      think="Which pandas text method is True when a message matches a pattern? You used it for \"subscribe\" in chapter 2.", search="python regular expressions"),
    R("Sort the missed spam", "kinds.py",
      "Read the counts, then the three messages with none of these.",
      ex("kinds"), "kinds.csv",
      guess=("Of the 37 spam it missed, which kind do you think is the biggest?", ["Spam with a web address", "Spam with a long phone number", "Spam with none of these: no link, number or price"], 2, ex("kinds_guess", "")),
      recall=("Why sort mistakes into kinds before you fix anything?", ["It makes the filter faster", "So you fix the biggest kind first, and know how much a fix can help at most", "Kinds are needed for cross-validation"], 1, "A fix for 6 mistakes out of 40 can't gain more than those 6. Counting first tells you where the gain is.")),
]}

MARKED = r'''
import re
import json
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

def mark(text):
    text = text.lower()
    text = re.sub(r"https?://\S+|www\.\S+|\S+\.(com|co\.uk|net)\S*", " weblink ", text)
    return re.sub(r"\d{5,}", " phonenumber ", text)

print(mark("Call 08717111821 or visit www.cashbin.co.uk now"))
for name, pre in [("As it is", None), ("Links and numbers marked", mark)]:
    pipeline = make_pipeline(TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), preprocessor=pre), LogisticRegression(C=100, max_iter=1000))
    scores = cross_val_score(pipeline, train["message"], train["spam"], cv=folds) * 100
    print(f"{name}: {scores.mean():.1f}% ± {scores.std():.1f}")
json.dump({"marked_cv_accuracy": round(scores.mean(), 1)}, open("marked.json", "w"))
'''

m22 = {"title": "Test the obvious fix", "goal": "By the end of this part you will have tried the fix that looks obvious, marking every web address and phone number, and seen the fair test say no: 98.7% against 99.0%.", "steps": [
    W("Mark links and numbers", "marked.py",
      "An idea: every web address is different, so the filter can't learn that \"a link\" means spam. Replace each one with the same word, weblink, and each long number with phonenumber, before the filter reads the text. Then cross-validate both ways.",
      "Twenty-three lines in colour, with a word in place of the ___. The tab of marked.py shows no white dot.",
      MARKED,
      "`re.sub(pattern, new, text)` replaces each match of the pattern with the new text. `mark` lowercases a message, then marks its links and long numbers. The print shows what it does to one message. `preprocessor=mark` tells the vectorizer to run `mark` on each message before it cuts it into pieces.",
      blanks=MARKED.replace("preprocessor=pre)", "preprocessor=___)"),
      think="In the loop, which name holds either None or the mark function?", search="python re.sub"),
    R("Test the fix", "marked.py",
      "Read the marked message first, then compare the two scores.",
      ex("marked"), "marked.json",
      guess=("Marking links and numbers: what will it do to the score?", ["It goes up: links mean spam", "It goes down a little", "It stays exactly the same"], 1, ex("marked_guess", "")),
      recall=("A fix that should help made the filter worse. What do you do?", ["Keep it anyway: the idea is good", "Drop it: an idea is only a guess until a fair test says yes", "Change the test until it agrees"], 1, "Most ideas don't work. That is why every one goes through the same fair test.")),
]}

BALANCED_A = '''
import json
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split, cross_val_predict, StratifiedKFold
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
for weight in [None, "balanced"]:
    pipeline = make_pipeline(TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)), LogisticRegression(C=100, max_iter=1000, class_weight=weight))
    guesses = cross_val_predict(pipeline, train["message"], train["spam"], cv=folds)
    missed = ((guesses == 0) & (train["spam"] == 1)).sum()
    false_alarms = ((guesses == 1) & (train["spam"] == 0)).sum()
    print(f"class_weight={weight}: {(guesses == train['spam']).mean() * 100:.1f}% right, spam missed: {missed}, false alarms: {false_alarms}")
json.dump({"balanced_cv_accuracy": round((guesses == train["spam"]).mean() * 100, 1)}, open("balanced.json", "w"))
'''
BALANCED_B = '''
pipeline.fit(train["message"], train["spam"])
guesses = pipeline.predict(test["message"])
accuracy = (guesses == test["spam"]).mean() * 100
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
false_alarms = ((guesses == 1) & (test["spam"] == 0)).sum()
print(f"The test, opened once: {accuracy:.1f}% right, {caught} of {test['spam'].sum()} spam caught, false alarms: {false_alarms}")
json.dump({"balanced_test_accuracy": round(accuracy, 1)}, open("balanced.json", "w"))
'''

m23 = {"title": "Fix the real problem: too strict", "goal": "By the end of this part you will have fixed what the mistakes really said: the filter is too strict. Counting each spam more: 99.2% instead of 99.0%, and on the test, 155 of 163 spam caught instead of 149.", "steps": [
    F("Read the docs for class_weight", "balanced.py",
      "The mistakes say the filter is too strict about spam, the rare kind. LogisticRegression has a setting for that, class_weight. scikit-learn explains how \"balanced\" is worked out on the page of its own tool for it, compute_class_weight. Find it, and read class_weight under Parameters.",
      "The page for compute_class_weight. Under Parameters, class_weight: if \"balanced\", the weights are n_samples / (n_classes * np.bincount(y)): all the messages, divided by 2 kinds times how many there are of each. The rarer the kind, the bigger its weight.",
      # Its own page, not LogisticRegression's: that tab may still be open from chapter 3, and would tick this off at once.
      r"scikit-learn\.org/.*generated/sklearn\.utils\.class_weight\.compute_class_weight", open="https://scikit-learn.org/stable/", link="https://scikit-learn.org/stable/modules/generated/sklearn.utils.class_weight.compute_class_weight.html",
      search="sklearn compute_class_weight balanced",
      recall=("Spam is 13% of the messages. With class_weight=\"balanced\", how much does one spam message count?", ["The same as a normal one", "About 7 times a normal one: rare kinds count more", "Half a normal one"], 1, "Balanced weights each kind by how rare it is: 87% normal against 13% spam is about 7 to 1, so each spam counts about 7 times.")),
    W("Make each spam count more", "balanced.py",
      "37 of the 40 mistakes are spam it missed, and most have no link or number to mark. The real problem is on one side: spam is only 13% of the messages, so the model learns that \"normal\" is the safe guess. `class_weight=\"balanced\"` makes each spam message count as much in training as about 7 normal ones.",
      "Eighteen lines in colour, with a word in place of the ___. The tab of balanced.py shows no white dot.",
      BALANCED_A,
      "The loop tries two filters that differ only in `class_weight`: None, each message counts the same, and \"balanced\", each kind counts the same in total. For each, it counts the misses and false alarms from cross-validation guesses. The last pipeline of the loop is the balanced one.",
      blanks=BALANCED_A.replace('for weight in [None, "balanced"]:', 'for weight in [None, "___"]:'),
      think="Which class_weight makes the rare kind count as much as the common one?", search="sklearn class_weight balanced"),
    R("Compare the two", "balanced.py",
      "Compare both lines: the misses, the false alarms, and the % right.",
      ex("balanced"), "balanced.json",
      guess=("With each spam counted more, what will happen?", ["Fewer misses, and a few more false alarms", "Fewer misses and fewer false alarms", "No change"], 0, ex("balanced_guess", ""))),
    W("Open the test once", "balanced.py",
      "Cross-validation chose the balanced filter. Train it on all the training messages, and open the test once.",
      "Seven more lines in colour. The tab shows no white dot.",
      BALANCED_B,
      "`pipeline` is still the balanced one from the loop's last turn. The counts are the same as in chapter 3's best.py, so you can compare: 98.8%, 149 caught, 2 false alarms."),
    R("Open the test once", "balanced.py",
      "Compare with chapter 3's best filter on the same test: 149 caught, 2 false alarms.",
      ex("balanced_test"), "balanced.json",
      recall=("How did reading the mistakes lead to the fix that worked?", ["It didn't: the fix was a guess", "Counting showed most were misses with no link or number: the filter was too strict, the links weren't the problem", "It showed which words to delete"], 1, "Error analysis: list the mistakes, sort them, count, and fix the biggest cause. Then test the fix fairly.")),
]}

DIAB_MISTAKES = '''
import json
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split, cross_val_predict, StratifiedKFold
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline

df = pd.read_csv("diabetes.csv")
X = df.drop(columns="Outcome")
y = df["Outcome"]
train_X, test_X, train_y, test_y = train_test_split(X, y, test_size=0.25, random_state=42, stratify=y)
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
for weight in [None, "balanced"]:
    guesses = cross_val_predict(make_pipeline(StandardScaler(), LogisticRegression(class_weight=weight)), train_X, train_y, cv=folds)
    missed = ((guesses == 0) & (train_y == 1)).sum()
    false_alarms = ((guesses == 1) & (train_y == 0)).sum()
    print(f"class_weight={weight}: {(guesses == train_y).mean() * 100:.1f}% right, missed {missed} of {train_y.sum()} with diabetes, false alarms: {false_alarms}")
json.dump({"diabetes_balanced_accuracy": round((guesses == train_y).mean() * 100, 1)}, open("diabetes_mistakes.json", "w"))
'''

m24 = {"title": "Do it again on new data: which mistake costs more?", "goal": "By the end of this part you will have read the diabetes model's mistakes, with less help: it misses 84 of the 201 women with diabetes. Balanced, it misses 54, but its % right goes down. You decide which matters more.", "steps": [
    W("Count the diabetes mistakes", "diabetes_mistakes.py",
      "The diabetes data again: 768 women, and whether they got diabetes. A health check that misses a sick person is worse than one that sends a healthy person for one more test. Count the model's mistakes on each side, then try it balanced.",
      "Nineteen lines in colour, with words in place of the ___. The tab of diabetes_mistakes.py shows no white dot.",
      DIAB_MISTAKES,
      "The same loop as in balanced.py, with the women in place of the messages, and the scaled logistic regression from chapter 3.",
      blanks=DIAB_MISTAKES.replace("guesses = cross_val_predict(", "guesses = ___(").replace("missed = ((guesses == 0) & (train_y == 1)).sum()", "missed = ((guesses == ___) & (train_y == 1)).sum()"),
      think="Which function gives each row a guess from a model that didn't see it? And a missed sick woman: what did the model guess, 0 or 1?"),
    R("Count the diabetes mistakes", "diabetes_mistakes.py",
      "Read the misses on both lines, then the % right.",
      ex("diabetes_mistakes"), "diabetes_mistakes.json",
      guess=("Balanced, the model misses fewer sick women. What happens to its % right?", ["It goes up, as for spam", "It goes down", "It stays the same"], 1, ex("diabetes_mistakes_guess", "")),
      recall=("The balanced model is less often right, but misses 30 fewer sick women. Which is better?", ["The one with more % right, always", "It depends on what each mistake costs: for a health check, a miss costs more, so balanced is better", "Neither: both make mistakes"], 1, "% right counts every mistake the same. Real mistakes don't cost the same, and choosing between them is a human decision, not the model's.")),
]}

# ---------- chapter 5: a language model ----------

LM = "sentence-transformers/all-MiniLM-L6-v2"

EMBED_A = f'''
import json
import pandas as pd
import torch
from transformers import AutoTokenizer, AutoModel
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold

name = "{LM}"
tokenizer = AutoTokenizer.from_pretrained(name)
model = AutoModel.from_pretrained(name)
weights = sum(p.numel() for p in model.parameters())
print(f"{{name}}: {{weights:,}} weights")
print(tokenizer.tokenize("W1NNER! You have w0n a FR33 pr1ze"))
json.dump({{"weights": weights}}, open("model_info.json", "w"))
'''
EMBED_B = '''
def embed(texts):
    vectors = []
    with torch.no_grad():
        for i in range(0, len(texts), 64):
            batch = tokenizer(list(texts[i:i + 64]), padding=True, truncation=True, max_length=64, return_tensors="pt")
            words = model(**batch).last_hidden_state
            mask = batch["attention_mask"].unsqueeze(-1)
            vectors.append((words * mask).sum(1) / mask.sum(1))
    return torch.cat(vectors).numpy()

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
train_vectors = embed(train["message"])
print("Each message is now", train_vectors.shape[1], "numbers")
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
scores = cross_val_score(LogisticRegression(max_iter=2000), train_vectors, train["spam"], cv=folds) * 100
print(f"Pretrained model + logistic regression: {scores.mean():.1f}% ± {scores.std():.1f}")
json.dump({"frozen_cv_accuracy": round(scores.mean(), 1)}, open("frozen.json", "w"))
'''
EMBED_C = '''
classifier = LogisticRegression(max_iter=2000).fit(train_vectors, train["spam"])
guesses = classifier.predict(embed(test["message"]))
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
false_alarms = ((guesses == 1) & (test["spam"] == 0)).sum()
print(f"The test: {(guesses == test['spam']).mean() * 100:.1f}% right, {caught} of {test['spam'].sum()} spam caught, false alarms: {false_alarms}")
yt = pd.read_csv("youtube.csv")
print(f"YouTube comments: {(classifier.predict(embed(yt['message'])) == yt['spam']).mean() * 100:.1f}% right")
trick = classifier.predict_proba(embed(["W1NNER! You have w0n a FR33 pr1ze. C4ll n0w to cla1m"]))[0, 1]
print(f"W1NNER: {trick * 100:.1f}% spam")
json.dump({"frozen_cv_accuracy": round(scores.mean(), 1), "frozen_test_accuracy": round((guesses == test["spam"]).mean() * 100, 1)}, open("frozen.json", "w"))
'''

m25 = {"title": "A model that already knows English", "goal": "By the end of this part you will have downloaded a small pretrained language model from Hugging Face, 22,713,216 weights trained on a billion sentence pairs, and seen how it cuts a text into pieces.", "steps": [
    F("Find a model on Hugging Face", "embed.py",
      "Hugging Face is the main website for sharing ML models: over a million, free. You need a small one that turns a sentence into numbers that capture what it means. Filter the models by the task Sentence Similarity, sort them by most downloads, and open all-MiniLM-L6-v2, near the top. Then read its model card: what it is for, how big its numbers are, its licence.",
      "The model card for sentence-transformers/all-MiniLM-L6-v2: it maps sentences to a 384 dimensional dense vector space, for tasks like clustering or semantic search, with an apache-2.0 licence.",
      r"huggingface\.co/sentence-transformers/all-MiniLM-L6-v2",
      open="https://huggingface.co/models", link="https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2",
      think="On the left, under Tasks, click Sentence Similarity. Sort by Most downloads.",
      search="huggingface sentence similarity models",
      recall=("Its model card says all-MiniLM-L6-v2 maps a sentence to how many numbers?", ["2: spam or not", "384", "22 million"], 1, "384 numbers per sentence: the card says so on its first line. 22 million is how many weights the model has, not what it gives you. A model card tells you both.")),
    W("Load the pretrained model", "embed.py",
      "Your filters learned English from 3,876 messages. The model you just found learned it from about a billion sentence pairs, before you ever saw it. Its name on Hugging Face is all its code needs: the first run downloads it (about 90 MB), and later runs use the copy on your Mac.",
      "Fifteen lines in colour, with words in place of the ___. The tab of embed.py shows no white dot.",
      EMBED_A,
      "`from_pretrained(name)` downloads the model by its name on Hugging Face, the first time only. The tokenizer cuts text into the pieces the model knows, and `AutoModel` is the model itself. `p.numel()` counts the numbers in each of its weight tables, and the sum is all its weights. `{weights:,}` prints the number with commas.",
      blanks=EMBED_A.replace(f'name = "{LM}"', 'name = "___"').replace("model = AutoModel.from_pretrained(name)", "model = AutoModel.from_pretrained(___)"),
      think="The model's full name, from the top of its Hugging Face page: the copy button next to it copies it. And which name holds it, for the model line?", search="huggingface transformers AutoModel from_pretrained"),
    R("Load the pretrained model", "embed.py",
      "The first run downloads the model: wait for it. Then read how it cut up the W1NNER text.",
      ex("lm_load"), "model_info.json",
      look=None,
      guess=("Your spam filter from chapter 4 has about 0.9 MB of weights. How many weights does this small language model have?", ["About 10,000", "About 1 million", "About 23 million"], 2, ex("lm_load_guess", ""))),
]}

m26 = {"title": "Use it as is", "goal": "By the end of this part you will have used the language model as is, to turn each message into 384 numbers, and trained your logistic regression on them: 98.2% ± 0.5, below your filter's 99.2%, but it isn't fooled by W1NNER.", "steps": [
    W("Turn every message into 384 numbers", "embed.py",
      "The model gives a list of numbers for each piece of a message. Their average is one list of 384 numbers for the whole message: close lists mean close meanings. Your own logistic regression then learns spam from those numbers. The language model doesn't change: it is frozen.",
      "Eighteen more lines in colour, with a word in place of the ___. The tab shows no white dot.",
      EMBED_B,
      "`embed` works on 64 messages at a time. `tokenizer(...)` turns them into pieces, padded to the same length (`padding`) and cut at 64 pieces (`truncation`). `last_hidden_state` is 384 numbers for each piece. `attention_mask` is 1 for a real piece and 0 for padding, so the average leaves the padding out. `torch.no_grad()` runs the model without training it.",
      blanks=EMBED_B.replace("train_vectors, train[\"spam\"], cv=folds)", "train_vectors, train[\"spam\"], cv=___)"),
      think="Which name holds the 5 folds, as in every chapter since chapter 2?", search="sentence embeddings mean pooling"),
    R("Cross-validate it", "embed.py",
      "It takes about half a minute. Compare its score with your best filter's: 99.2% ± 0.3.",
      ex("lm_frozen"), "frozen.json",
      guess=("A model that learned from a billion sentence pairs, with your logistic regression on top. Against your filter's 99.2%?", ["Higher: about 99.8%", "A little lower: about 98%", "Much lower: about 90%"], 1, ex("lm_frozen_guess", ""))),
    W("Test it on new places", "embed.py",
      "Open the test once, then try it on the YouTube comments it never learned from, and on the W1NNER trick that fooled your word filter in chapter 1.",
      "Ten more lines in colour, with a word in place of the ___. The tab shows no white dot.",
      EMBED_C,
      "`classifier` is the logistic regression, trained on all the training vectors. Each text is turned into numbers with `embed` before it is judged. `predict_proba(...)[0, 1]` is the chance of spam for the one W1NNER text.",
      blanks=EMBED_C.replace('guesses = classifier.predict(embed(test["message"]))', 'guesses = classifier.predict(embed(___["message"]))'),
      think="Which part is opened once, at the end?"),
    R("Test it on new places", "embed.py",
      "Compare each line with your filter: on the test, 155 caught and 4 false alarms; on YouTube, 59.8% before it learned any comments.",
      ex("lm_frozen_test"), "frozen.json",
      recall=("The language model scores lower on the test, but isn't fooled by W1NNER. Why?", ["It saw W1NNER before", "It cuts W1NNER into pieces it knows, and it knows what the rest of the message means", "It is bigger, so it is always better"], 1, "A pretrained model brings knowledge from its own training: what words mean, and how they are spelled wrong. Your filter knows only your messages.")),
]}

TUNE_A = f'''
import json
import pandas as pd
import torch
from torch import nn
from transformers import AutoTokenizer, AutoModel
from sklearn.model_selection import train_test_split

torch.manual_seed(0)
name = "{LM}"
tokenizer = AutoTokenizer.from_pretrained(name)
model = AutoModel.from_pretrained(name)
head = nn.Linear(384, 1)
df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])

def score(texts):
    batch = tokenizer(list(texts), padding=True, truncation=True, max_length=64, return_tensors="pt")
    words = model(**batch).last_hidden_state
    mask = batch["attention_mask"].unsqueeze(-1)
    return head((words * mask).sum(1) / mask.sum(1)).squeeze(1)
'''
TUNE_B = '''
optimizer = torch.optim.AdamW(list(model.parameters()) + list(head.parameters()), lr=3e-5)
loss_fn = nn.BCEWithLogitsLoss()
texts = list(train["message"])
labels = torch.tensor(train["spam"].values, dtype=torch.float32)
model.train()
for epoch in range(2):
    order = torch.randperm(len(texts))
    for i in range(0, len(texts), 32):
        batch = order[i:i + 32]
        loss = loss_fn(score([texts[j] for j in batch]), labels[batch])
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
    print(f"Epoch {epoch + 1}: loss {loss.item():.3f}")
'''
TUNE_C = '''
model.eval()
def guess(texts):
    with torch.no_grad():
        return torch.cat([score(texts[i:i + 64]) > 0 for i in range(0, len(texts), 64)]).int().numpy()

guesses = guess(list(test["message"]))
caught = ((guesses == 1) & (test["spam"] == 1)).sum()
false_alarms = ((guesses == 1) & (test["spam"] == 0)).sum()
print(f"The test: {(guesses == test['spam']).mean() * 100:.1f}% right, {caught} of {test['spam'].sum()} spam caught, false alarms: {false_alarms}")
yt = pd.read_csv("youtube.csv")
print(f"YouTube comments: {(guess(list(yt['message'])) == yt['spam']).mean() * 100:.1f}% right")
json.dump({"finetuned_test_accuracy": round((guesses == test["spam"]).mean() * 100, 1)}, open("finetuned.json", "w"))
'''

m27 = {"title": "Fine-tune it", "goal": "By the end of this part you will have fine-tuned the language model on your messages, its own weights and a new head: 98.8% on the test, 154 caught and 6 false alarms, and 67.4% on YouTube comments, the best yet on a place it never learned.", "steps": [
    W("Load it again, with a head", "finetune.py",
      "Fine-tuning goes one step further: the model's own 22 million weights learn a little from your messages too. On top goes a head: one layer that turns the 384 numbers into one spam score, like the last layer of your network in chapter 1.",
      "Twenty lines in colour, with a number in place of the ___. The tab of finetune.py shows no white dot.",
      TUNE_A,
      "`nn.Linear(384, 1)` is the head: 384 numbers in, 1 score out. `score` does what `embed` did, then the head: a score above 0 means spam. It has no `torch.no_grad()`, because this time the model trains. `torch.manual_seed(0)` makes the head start the same way each time, so your numbers match these.",
      blanks=TUNE_A.replace("head = nn.Linear(384, 1)", "head = nn.Linear(___, 1)"),
      think="How many numbers does the model give for each message?", search="fine-tuning a pretrained model pytorch"),
    F("Read the docs for AdamW", "finetune.py",
      "The loop uses PyTorch's AdamW optimizer, with a learning rate (lr) much smaller than its usual one. Find AdamW in PyTorch's docs (search for it at the top), and read lr under Parameters: its default.",
      "The page for torch.optim.AdamW. Under Parameters, lr: the learning rate, 1e-3 (0.001) by default.",
      r"pytorch\.org/docs/[^/]+/generated/torch\.optim\.AdamW",
      open="https://docs.pytorch.org/docs/stable/", link="https://docs.pytorch.org/docs/stable/generated/torch.optim.AdamW.html",
      search="pytorch AdamW",
      recall=("AdamW's usual lr is 0.001. Why does fine-tuning use 0.00003, about 30 times smaller?", ["To train faster", "The model already knows a lot: big steps would wipe it out, small ones adjust it", "PyTorch needs it on a Mac"], 1, "Fine-tuning nudges weights that are already good. A usual-size step would undo what the model learned from a billion sentence pairs.")),
    W("Write the training loop", "finetune.py",
      "The same loop as your network in chapter 1: guess, measure the loss, find how each weight should move, move it. Now 32 messages at a time, in a new random order each epoch, for 2 epochs: about a minute and a half.",
      "Fourteen more lines in colour, with words in place of the ___. The tab shows no white dot.",
      TUNE_B,
      "`AdamW` nudges the weights of the model and the head. `lr=3e-5` is a very small step (0.00003): the model already knows a lot, and big steps would wipe it out. `torch.randperm` shuffles the order each epoch. Each turn of the inner loop trains on 32 messages: a batch.",
      blanks=TUNE_B.replace("        optimizer.zero_grad()\n        loss.backward()\n        optimizer.step()", "        optimizer.zero_grad()\n        loss.___()\n        optimizer.___()"),
      think="The four lines of every training step, from chapter 1: clear the directions, measure the loss, find the new directions, move the weights. Which two are missing?"),
    W("Score it once", "finetune.py",
      "Open the test once, and try the YouTube comments again.",
      "Twelve more lines in colour, with a word in place of the ___. The tab shows no white dot.",
      TUNE_C,
      "`model.eval()` switches the model from training to judging. `guess` scores 64 texts at a time without training, and `> 0` turns each score into spam (1) or not (0).",
      blanks=TUNE_C.replace("    with torch.no_grad():", "    with torch.___():"),
      think="Which torch block runs a model without training it?"),
    R("Fine-tune it", "finetune.py",
      "It takes about a minute and a half: the loss line comes after each epoch. Then compare with the frozen model and with your filter.",
      ex("lm_finetune"), "finetuned.json",
      guess=("Your filter got 59.8% on YouTube comments. Fine-tuned on your messages only, how will this model do on them?", ["Worse than your filter", "About the same: 60%", "Better: about 67%"], 2, ex("lm_finetune_guess", "")),
      recall=("What is the difference between using a pretrained model as is, and fine-tuning it?", ["None: both train the whole model", "As is, only your model on top learns; fine-tuned, the pretrained model's own weights learn a little too", "Fine-tuning downloads a bigger model"], 1, "Frozen is fast and simple. Fine-tuning costs more time and care, and here it paid off: more spam caught, and better on a new place.")),
]}

WORTH_A = '''
import json
import pickle
import time
import pandas as pd
import torch
from transformers import AutoTokenizer, AutoModel
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_messages.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["spam"])
yours = make_pipeline(TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)), LogisticRegression(C=100, max_iter=1000, class_weight="balanced"))
yours.fit(train["message"], train["spam"])
start = time.time()
yours.predict(test["message"])
your_time = time.time() - start
your_mb = len(pickle.dumps(yours)) / 1e6
'''
WORTH_B = f'''
name = "{LM}"
tokenizer = AutoTokenizer.from_pretrained(name)
model = AutoModel.from_pretrained(name)
start = time.time()
with torch.no_grad():
    for i in range(0, len(test), 64):
        model(**tokenizer(list(test["message"][i:i + 64]), padding=True, truncation=True, max_length=64, return_tensors="pt"))
model_time = time.time() - start
model_mb = sum(p.numel() for p in model.parameters()) * 4 / 1e6

print(f"Your filter: {{your_mb:.1f}} MB, {{len(test) / your_time:,.0f}} messages a second")
print(f"The language model: {{model_mb:.1f}} MB, {{len(test) / model_time:,.0f}} messages a second")
print(f"The language model is {{model_mb / your_mb:.0f}} times bigger and {{model_time / your_time:.0f}} times slower")
json.dump({{"your_mb": round(your_mb, 1), "model_mb": round(model_mb, 1)}}, open("worth_it.json", "w"))
'''

m28 = {"title": "Is it worth it?", "goal": "By the end of this part you will have measured what the language model costs: 96 times bigger than your filter (90.9 MB against 0.9 MB), and tens of times slower. Then you decide where it is worth it.", "steps": [
    W("Time and weigh your filter", "worth_it.py",
      "A better score has a price: size on disk, and time for each message. On a phone, or for millions of messages a day, that price matters. First your filter: how big it is saved, and how long it takes to judge the 1,293 test messages.",
      "Eighteen lines in colour, with a word in place of the ___. The tab of worth_it.py shows no white dot.",
      WORTH_A,
      "This is your best filter from chapter 4. `time.time()` is the clock in seconds: the time after `predict` minus the time before. `pickle.dumps` turns the whole pipeline into bytes, as it would be saved, and `/ 1e6` gives megabytes (MB).",
      blanks=WORTH_A.replace("your_time = time.time() - start", "your_time = time.time() - ___"),
      think="Which name holds the clock's time from just before predict?", search="python time.time pickle"),
    W("Time and weigh the language model", "worth_it.py",
      "Now the same for the language model: only the work of turning the test messages into numbers, without even the logistic regression on top.",
      "Fourteen more lines in colour. The tab shows no white dot.",
      WORTH_B,
      "Each weight is a 32-bit number: 4 bytes. So the weights times 4, over a million, is its size in MB. `{len(test) / your_time:,.0f}` is how many messages a second, with commas and no decimals."),
    R("Is it worth it?", "worth_it.py",
      "The speeds change a little each run; the sizes don't. Read the last line.",
      ex("worth_it"), "worth_it.json",
      guess=("How many times bigger is the language model than your filter?", ["About 2 times", "About 10 times", "About 100 times"], 2, ex("worth_it_guess", "")),
      recall=("Your filter: 99.1% on the test, 0.9 MB, very fast. The fine-tuned model: 98.8%, 90.9 MB, much slower, but 67.4% on YouTube. Which should a phone's spam filter use?", ["The language model: it is newer", "Your filter for texts like these; the language model where messages come from new places and it is worth the cost", "Neither"], 1, "There is no best model, only the best one for the job: its score where it will be used, its size, its speed. Saying why is what makes a choice an engineer's.")),
]}

REVIEWS_LM_A = '''
import json
import pandas as pd
import torch
from transformers import AutoTokenizer, AutoModel
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold
from sklearn.pipeline import make_pipeline

df = pd.read_csv("clean_reviews.csv")
train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["good"])
folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
words = cross_val_score(make_pipeline(CountVectorizer(), MultinomialNB()), train["text"], train["good"], cv=folds) * 100
print(f"Word counting: {words.mean():.1f}% ± {words.std():.1f}")
'''
REVIEWS_LM_B = f'''
name = "{LM}"
tokenizer = AutoTokenizer.from_pretrained(name)
model = AutoModel.from_pretrained(name)
vectors = []
with torch.no_grad():
    for i in range(0, len(train), 32):
        batch = tokenizer(list(train["text"][i:i + 32]), padding=True, truncation=True, max_length=256, return_tensors="pt")
        mask = batch["attention_mask"].unsqueeze(-1)
        vectors.append((model(**batch).last_hidden_state * mask).sum(1) / mask.sum(1))
vectors = torch.cat(vectors).numpy()
meaning = cross_val_score(LogisticRegression(max_iter=2000), vectors, train["good"], cv=folds) * 100
print(f"Pretrained model + logistic regression: {{meaning.mean():.1f}}% ± {{meaning.std():.1f}}")
json.dump({{"reviews_words_accuracy": round(words.mean(), 1), "reviews_lm_accuracy": round(meaning.mean(), 1)}}, open("reviews_lm.json", "w"))
'''

m29 = {"title": "Do it again on new data: game reviews", "goal": "By the end of this part you will have asked the same question of the game reviews from chapter 1, with less help: word counting 87.1% ± 1.3, the language model 87.3% ± 1.5. A tie, at 100 times the size.", "steps": [
    W("Count words in the reviews, fairly", "reviews_lm.py",
      "The game reviews from chapter 1, saved as clean_reviews.csv: 2,996 player reviews of Animal Crossing: New Horizons, good or bad. Reviews are longer than texts, with more meaning in them: a place where a language model might pay off. First the word counter, cross-validated.",
      "Sixteen lines in colour, with words in place of the ___. The tab of reviews_lm.py shows no white dot.",
      REVIEWS_LM_A,
      "The same split, folds and word counter as before, on the reviews: the `text` column, and `good` as the answer.",
      blanks=REVIEWS_LM_A.replace('train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["good"])', 'train, test = train_test_split(df, test_size=0.25, random_state=42, stratify=df["___"])').replace("words = cross_val_score(", "words = ___("),
      think="Which column is the answer for the reviews? And which function gives the 5 fold scores?"),
    W("Then the language model", "reviews_lm.py",
      "Now the language model as is, with logistic regression on top. Reviews are long, so it reads up to 256 pieces of each: about half a minute.",
      "Thirteen more lines in colour, with a number in place of the ___. The tab shows no white dot.",
      REVIEWS_LM_B,
      "The same as `embed` in embed.py, written out in place, 32 reviews at a time, with `max_length=256` so it reads more of each review.",
      blanks=REVIEWS_LM_B.replace("max_length=256", "max_length=___"),
      think="How many pieces of each review should it read? The text above says."),
    R("Compare them on reviews", "reviews_lm.py",
      "Compare the two scores, with their ±.",
      ex("reviews_lm"), "reviews_lm.json",
      guess=("On long game reviews, will the language model beat word counting?", ["Yes, by a lot: about 95%", "A tie: about 87% each", "No: it does much worse"], 1, ex("reviews_lm_guess", "")),
      recall=("The language model ties with word counting on the reviews. What would you use, and why?", ["The language model: it understands meaning", "Word counting: the same score, 100 times smaller and much faster", "Neither"], 1, "When two models tie, the smaller, faster, simpler one wins. A bigger model has to earn its cost.")),
]}

course = {
    "idea": {
        "title": "Spam Catcher",
        "pitch": "Build a filter that catches spam texts, test it on texts you write yourself, trick it like a spammer would, then fix it, from counting words to a neural network in PyTorch.",
        "whyItFits": "Everyone gets spam. 5,169 real text messages show how a computer reads text: words become numbers, and a model you train in seconds catches 149 of 163 spam texts. Then you see its limits, and fix them.",
        "skillsTaught": ["Turning text into numbers", "Baselines, and why accuracy can lie", "Naive Bayes", "Reading a model's mistakes", "Thresholds: false alarms against misses", "Tricking a model, and fixing it", "A neural network in PyTorch"],
        "estimatedHours": 4,
        "finishedLooksLike": "Python scripts that clean 5,169 real texts and train a spam filter on them, from a do-nothing 87.4% to a 98.4% word counter that catches 149 of 163 spam texts, a filter that judges texts you write and that W1NNER no longer fools, a PyTorch network, and the same ideas on 2,996 game reviews.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Spam Catcher"},
            {"kind": "text", "label": "5,169 real texts, 653 of them spam"},
            {"kind": "chart", "label": "The 15 words that most mean spam"},
            {"kind": "table", "label": "Your texts: chance of spam"},
            {"kind": "table", "label": "Accuracy: 87.4% to 98.4%"},
        ]},
        "stack": "ml",
    },
    # Every chapter here is written. A chapter with no parts would show as "coming": don't add one before it is written.
    "chapters": [
        {"title": "A working filter", "goal": "A spam filter that catches 149 of 163 spam texts, and you know where it goes wrong.", "hours": 5, "milestones": [m1, m2, m3, m4, m5, m6, m7, m8, m9]},
        {"title": "A fair test", "goal": "A score you can trust: a line chosen without the test, cross-validation, spam from a new place, and one honest score card.", "hours": 3, "milestones": [m10, m11, m12, m13, m14]},
        {"title": "Better models", "goal": "Logistic regression, TF-IDF, a tuned setting and a linear SVM against Naive Bayes, 12 filters in one fair table, and the best one tested once.", "hours": 2, "milestones": [m15, m16, m17, m18, m19]},
        {"title": "Error analysis", "goal": "The best filter's mistakes found without the test, sorted into kinds and counted, an obvious fix that fails, and the real fix: 155 of 163 spam caught.", "hours": 2, "milestones": [m20, m21, m22, m23, m24]},
        {"title": "A language model", "goal": "A small pretrained language model from Hugging Face, used as is and fine-tuned, against your filter: its score at home and on a new place, its size and its speed.", "hours": 3, "milestones": [m25, m26, m27, m28, m29], "packages": ["transformers==5.24.1"]},
    ],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for ch in course["chapters"] for m in ch["milestones"]), "steps")
