# Builds src/core/courses/spam-filter.json. Run: python3 build.py <out.json>
import json, sys

SMS = "https://raw.githubusercontent.com/justmarkham/pycon-2016-tutorial/master/data/sms.tsv"
REVIEWS = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2020/2020-05-05/user_reviews.tsv"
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

def C(title, file, why, expect, replaces, line):
    return {"type": "change", "title": title, "file": file, "why": why, "expect": expect, "replaces": replaces, "line": line}

E = json.load(open(sys.argv[2]))
def ex(key, fallback="It runs with no error."):
    return E.get(key, fallback)

m1 = {"title": "Get the messages", "goal": "By the end of this part you will have clean_messages.csv: 5,169 real text messages, each marked spam or not, with no message in twice.", "steps": [
    G("Write the download script", "fetch_data.py",
      "You get the messages once and keep a copy in your folder. Every later script reads the copy: no wait, no internet.",
      "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{SMS}"
print("Downloading the text messages...")
df = pd.read_csv(url, sep="\\t", header=None, names=["label", "message"])
df.to_csv("raw_messages.csv", index=False)
print(f"Saved {{len(df)}} messages to raw_messages.csv")
''',
      "These are 5,572 real text messages, collected by researchers in the UK and Singapore and shared by the UCI Machine Learning Repository. The file is a .tsv: a tab (`\\t`) between the columns, not a comma. It has no header row, so `header=None` and `names=` give the two columns their names: label (spam or ham, a normal message) and message."),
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
    W("Load and clean the reviews", "reviews.py",
      "New data: player reviews of Animal Crossing: New Horizons, each with a grade from 0 to 10. A grade of 5 or more is a good review. You did each of these steps before, on the messages.",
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

url = "{REVIEWS}"
df = pd.read_csv(url, sep="___")
df = df.___("text")
df["text"] = df["text"].str.replace("Expand$", "", regex=True)
df["good"] = (df["grade"] >= ___).astype(int)
print(f"{{len(df)}} reviews, {{df['good'].mean() * 100:.1f}}% of them good")
df.to_csv("clean_reviews.csv", index=False)
''',
      think="Remember the messages: what is between the columns of a .tsv file? Which method took out the messages in twice? And which grade is the lowest good one?"),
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
    # Chapter 1 is written. Chapters 2 to 7 are planned: they show as "coming" until their parts are written.
    "chapters": [
        {"title": "A working filter", "goal": "A spam filter that catches 149 of 163 spam texts, and you know where it goes wrong.", "hours": 5, "milestones": [m1, m2, m3, m4, m5, m6, m7, m8, m9]},
        {"title": "A fair test", "goal": "A score you can trust: a test set locked away, cross-validation, and spam from a new place.", "hours": 5, "milestones": []},
        {"title": "Better models", "goal": "TF-IDF and logistic regression against Naive Bayes, in one results table, the best picked fairly.", "hours": 5, "milestones": []},
        {"title": "Error analysis", "goal": "50 mistakes sorted into kinds, the biggest kind fixed, and the gain measured.", "hours": 5, "milestones": []},
        {"title": "A language model", "goal": "A small language model trained on your texts, against your filter: score, speed and size.", "hours": 6, "milestones": []},
        {"title": "Ship it", "goal": "Your filter as a small web page anyone can try, with tests.", "hours": 5, "milestones": []},
        {"title": "Write-up", "goal": "A README with your results, charts and a model card: a project you can show.", "hours": 3, "milestones": []},
    ],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for ch in course["chapters"] for m in ch["milestones"]), "steps")
