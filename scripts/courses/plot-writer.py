# Builds src/core/courses/plot-writer.json. Run: python3 build.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

URL = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/data/2021/2021-04-20/netflix_titles.csv"
SMS = "https://raw.githubusercontent.com/justmarkham/pycon-2016-tutorial/master/data/sms.tsv"

LOOK = '''
import pandas as pd

texts = pd.read_csv("raw_plots.csv")["description"]
print(f"{len(texts)} descriptions")
print(texts.head(3).tolist())
print(f"Characters in all: {texts.str.len().sum()}")
print(f"Different characters: {len(set(''.join(texts)))}")
print(texts.str.len().describe().round(0))
texts.str.len().describe().to_csv("lengths.csv")
'''
CLEAN = '''
import pandas as pd

texts = pd.read_csv("raw_plots.csv")["description"]
keep = set("abcdefghijklmnopqrstuvwxyz ,.'-")
lines = []
for text in texts.str.lower():
    lines.append("".join(ch for ch in text if ch in keep))
print(lines[0])
print(f"{len(set(''.join(lines)))} different characters left")
with open("plots.txt", "w") as f:
    f.write("\\n".join(lines))
'''
COUNT1 = '''
import math
import random
from collections import Counter

lines = open("plots.txt").read().split("\\n")
pairs = Counter()
for line in lines:
    text = "|" + line + "|"
    for a, b in zip(text, text[1:]):
        pairs[(a, b)] += 1
print(pairs.most_common(5))
with open("pairs.txt", "w") as f:
    f.write(str(pairs.most_common(50)))
after = {}
for (a, b), n in pairs.items():
    after.setdefault(a, []).append((b, n))
'''
COUNT2 = '''
random.seed(0)
samples = []
for _ in range(3):
    ch, out = "|", ""
    while len(out) < 120:
        options = after[ch]
        ch = random.choices([b for b, n in options], [n for b, n in options])[0]
        if ch == "|":
            break
        out += ch
    samples.append(out)
    print(out)
with open("count_samples.txt", "w") as f:
    f.write("\\n".join(samples))
'''
COUNT3 = '''
total = sum(pairs.values())
loss = 0
for (a, b), n in pairs.items():
    out_of = sum(m for c, m in after[a])
    loss -= n * math.log(n / out_of)
print(f"Counting model loss: {loss / total:.3f}")
'''
NET1 = '''
import torch
import matplotlib.pyplot as plt
from torch import nn

torch.manual_seed(0)
lines = open("plots.txt").read().split("\\n")
chars = sorted(set("".join(lines))) + ["|"]
index = {ch: i for i, ch in enumerate(chars)}
CONTEXT = 3
inputs, targets = [], []
for line in lines:
    window = [index["|"]] * CONTEXT
    for ch in line + "|":
        inputs.append(window)
        targets.append(index[ch])
        window = window[1:] + [index[ch]]
x = torch.tensor(inputs)
y = torch.tensor(targets)
print(f"{len(chars)} characters, {len(x)} examples of {CONTEXT} characters and the next one")
'''
NET2 = '''
model = nn.Sequential(nn.Embedding(len(chars), 24), nn.Flatten(), nn.Linear(24 * CONTEXT, 256), nn.ReLU(), nn.Linear(256, len(chars)))
loss_fn = nn.CrossEntropyLoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.003)
'''
NET3 = '''
losses = []
for step in range(4000):
    batch = torch.randint(0, len(x), (512,))
    loss = loss_fn(model(x[batch]), y[batch])
    optimizer.zero_grad()
    loss.backward()
    optimizer.step()
    losses.append(loss.item())
print(f"Loss: {losses[0]:.3f} at the start, {sum(losses[-200:]) / 200:.3f} at the end")
plt.plot(losses)
plt.xlabel("step")
plt.ylabel("loss")
plt.savefig("net_loss.png")
'''
NET4 = '''
TEMPERATURE = 1.0
generator = torch.Generator().manual_seed(1)
samples = []
for _ in range(4):
    window, out = [index["|"]] * CONTEXT, ""
    while len(out) < 150:
        with torch.no_grad():
            chances = torch.softmax(model(torch.tensor([window]))[0] / TEMPERATURE, dim=0)
        i = torch.multinomial(chances, 1, generator=generator).item()
        if chars[i] == "|":
            break
        out += chars[i]
        window = window[1:] + [i]
    samples.append(out)
    print(out)
with open("samples.txt", "w") as f:
    f.write("\\n".join(samples))
'''
SPAM1 = f'''
import pandas as pd
import torch
from torch import nn

torch.manual_seed(0)
df = pd.read_csv("{SMS}", sep="\\t", header=None, names=["label", "message"])
spam = df[df["label"] == "spam"]["message"].drop_duplicates().str.lower()
keep = set("abcdefghijklmnopqrstuvwxyz0123456789 ,.!'-")
lines = ["".join(ch for ch in text if ch in keep) for text in spam]
print(f"{{len(lines)}} spam texts to learn from")
'''
SPAM2 = '''
chars = sorted(set("".join(lines))) + ["|"]
index = {ch: i for i, ch in enumerate(chars)}
CONTEXT = 8
inputs, targets = [], []
for line in lines:
    window = [index["|"]] * CONTEXT
    for ch in line + "|":
        inputs.append(window)
        targets.append(index[ch])
        window = window[1:] + [index[ch]]
x = torch.tensor(inputs)
y = torch.tensor(targets)
model = nn.Sequential(nn.Embedding(len(chars), 24), nn.Flatten(), nn.Linear(24 * CONTEXT, 256), nn.ReLU(), nn.Linear(256, len(chars)))
loss_fn = nn.CrossEntropyLoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.003)
'''
SPAM3 = '''
for step in range(3000):
    batch = torch.randint(0, len(x), (512,))
    loss = loss_fn(model(x[batch]), y[batch])
    optimizer.zero_grad()
    loss.backward()
    optimizer.step()
print(f"Loss at the end: {loss.item():.3f}")
generator = torch.Generator().manual_seed(1)
samples = []
for _ in range(4):
    window, out = [index["|"]] * CONTEXT, ""
    while len(out) < 150:
        with torch.no_grad():
            chances = torch.softmax(model(torch.tensor([window]))[0] / 0.7, dim=0)
        i = torch.multinomial(chances, 1, generator=generator).item()
        if chars[i] == "|":
            break
        out += chars[i]
        window = window[1:] + [i]
    samples.append(out)
    print(out)
with open("fake_spam.txt", "w") as f:
    f.write("\\n".join(samples))
'''

m1 = {"title": "Get the plots", "goal": "By the end of this part you will have plots.txt: 7,787 real Netflix descriptions in small letters, one per line, the text your model will learn to write.", "steps": [
    G("Write the download script", "fetch_data.py", "You get the data once and keep a copy: every later script reads the copy.", "fetch_data.py is in your folder, with 7 lines.",
      f'''
import pandas as pd

url = "{URL}"
print("Downloading the Netflix descriptions...")
df = pd.read_csv(url)
df[["title", "description"]].to_csv("raw_plots.csv", index=False)
print(f"Saved {{len(df)}} descriptions to raw_plots.csv")
''',
      "Every film and show on Netflix in 2021, shared by the TidyTuesday project. Only the title and the short description are kept: the description is what your model learns to write."),
    R("Download the plots", "fetch_data.py", "Now the data is in your folder as raw_plots.csv.", ex("fetch"), "raw_plots.csv"),
    W("Look at the descriptions", "look.py", "A model that writes text learns from characters. First you look: how much text, how long each is, and how many different characters there are.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`str.len()` is the number of characters in each description. `''.join(texts)` makes all of them one long text, and `set(...)` keeps each different character once.",
      blanks=blank(LOOK, ('print(f"Different characters: {len(set(\'\'.join(texts)))}")', 'print(f"Different characters: {len(___(\'\'.join(texts)))}")')),
      think="Which Python type keeps each different value only once?"),
    R("Look at the descriptions", "look.py", "Read the numbers: how much text, and how many characters?", ex("look"), "lengths.csv",
      guess=("Letters, digits, spaces, signs, accents… how many different characters do you think the descriptions use?", ["About 30", "About 120", "About 1,000"], 1, ex("look_guess", ""))),
    W("Keep small letters and a few signs", "clean.py", "Fewer characters make an easier start: small letters, the space, and , . ' - only. Then the model has 31 choices for each next character, not 118.",
      "Some lines in colour, with a word in place of the ___. The tab of clean.py shows no white dot.", CLEAN,
      "`str.lower()` makes every letter small. For each description, the inner line keeps only the characters in keep. Each description becomes one line of plots.txt.",
      blanks=blank(CLEAN, ('for text in texts.str.lower():', 'for text in texts.str.___():')),
      think="Which text method makes every letter small?"),
    R("Clean the descriptions", "clean.py", "Read the first description: what is gone?", ex("clean"), "plots.txt"),
]}

m2 = {"title": "Write by counting", "goal": "By the end of this part you will have written fake plots with the simplest model there is, counts of which character follows which, and measured how good it is with a loss.", "steps": [
    W("Count which character follows which", "counts.py", "The simplest way to write like the plots: count, for each character, which characters come next, and how often.",
      "Some lines in colour. The tab of counts.py shows no white dot.", COUNT1,
      "`|` marks the start and the end of each line. `zip(text, text[1:])` goes through each character and the one after it. `Counter` counts each pair, and the 50 most common go in pairs.txt. after holds, for each character, the ones that came next and how many times."),
    R("Count the pairs", "counts.py", "Read the 5 most common pairs.", ex("count1"), "pairs.txt",
      guess=("Which pair of characters do you think is the most common in the plots?", ["t then h", "s then a space", "e then r"], 1, ex("count1_guess", ""))),
    W("Write with the counts", "counts.py", "Now write: start at |, pick the next character with the chances the counts give, again and again, until | comes up.",
      "Some more lines in colour. The tab shows no white dot.", COUNT2,
      "`random.choices(characters, weights)` picks one character: a pair seen 1,000 times is picked 10 times as often as one seen 100 times. `random.seed(0)` makes your picks the same as these."),
    R("Write three fake plots", "counts.py", "Read them aloud.", ex("count2"), "count_samples.txt"),
    C("Roll the dice again", "counts.py", "The picks are random, so another seed writes other plots.",
      "The seed line now says 1. The tab shows no white dot.", "random.seed(0)", "random.seed(1)"),
    R("Write three more", "counts.py", "New plots, the same kind of gibberish.", ex("count2b"), "count_samples.txt"),
    W("Measure the counting model", "counts.py", "A loss says how surprised the model is by the real text: the smaller, the better it predicts each next character. This is the number your network must beat.",
      "Some more lines in colour. The tab shows no white dot.", COUNT3,
      "For each pair, the model gives the next character a chance: n out of all the pairs that start the same way. The loss is the average of minus the log of that chance, the same cross-entropy loss a network uses."),
    R("Score the counting model", "counts.py", "Note the loss: the network will be judged against it.", ex("count3"), "count_samples.txt",
      recall=("Why does the counting model write words that aren't real?", ["Its counts are wrong", "It only knows the one character before: it can't remember a whole word", "It writes too fast"], 1, "With a memory of one character, it can't know it is in the middle of 'mystery'. A model needs to see more of what came before.")),
]}

m3 = {"title": "A network that predicts the next character", "goal": "By the end of this part you will have trained a neural network that looks at the last 3 characters and predicts the next one, the same task as the models behind ChatGPT, at a tiny size.", "steps": [
    W("Turn the text into examples", "net.py", "A network learns from examples: here, 3 characters, and the one that came next. Every position of every plot is one example.",
      "Some lines in colour, with a number in place of the ___. The tab of net.py shows no white dot.", NET1,
      "Each character gets a number (index). window holds the numbers of the last CONTEXT characters, starting with |. For each character of a line, the window is an input and the character is its target. Then the window moves on by one.",
      blanks=blank(NET1, ('CONTEXT = 3', 'CONTEXT = ___')),
      think="The network looks at the last 3 characters. What is CONTEXT?"),
    W("Build the network", "net.py", "Embedding gives each character a list of 24 numbers it learns. Then a hidden layer of 256 units, and one output per character: how likely each one is next.",
      "Some more lines in colour, with a word in place of the ___. The tab shows no white dot.", NET2,
      "`nn.Embedding(len(chars), 24)` turns each character's number into 24 learned numbers. `nn.Flatten()` puts the 3 characters' numbers in one row of 72. `CrossEntropyLoss` is the loss for picking one answer out of many, the same one you measured for the counts.",
      blanks=blank(NET2, ('loss_fn = nn.CrossEntropyLoss()', 'loss_fn = nn.___()')),
      think="Which loss fits picking one answer out of many, here one character out of 31?", search="nn.Embedding"),
    W("Train it", "net.py", "4,000 steps, each on 512 random examples: guess, measure, find the directions, move.",
      "Some more lines in colour, with a word in place of the ___. The tab shows no white dot.", NET3,
      "`torch.randint(0, len(x), (512,))` picks 512 random examples: a batch. The four lines of every training step follow. The last print is the average of the last 200 losses, as each batch's loss jumps around.",
      blanks=blank(NET3, ('    loss.backward()', '    loss.___()')),
      think="Which method finds how each weight should move to make the loss smaller?"),
    R("Train the network", "net.py", "Compare its loss with the counting model's.", ex("net1"), "net_loss.png",
      look="The loss falls fast in the first few hundred steps, then slowly, and it never stops jumping: each batch is different.",
      guess=("The counting model's loss was about 2.4. Will the network, seeing 3 characters, do better?", ["No, about the same", "Yes, about 1.8", "Yes, close to 0"], 1, ex("net1_guess", ""))),
    W("Let it write", "net.py", "Writing is predicting again and again: give it the last 3 characters, pick the next one with its chances, add it, repeat.",
      "Some more lines in colour. The tab shows no white dot.", NET4,
      "`softmax` turns the network's outputs into chances that add up to 1. Dividing by TEMPERATURE first changes how bold it is. `torch.multinomial` picks one character with those chances. The window moves on by the new character."),
    R("Write four plots", "net.py", "Compare with the counting model's plots.", ex("net2"), "samples.txt",
      recall=("How does a model like this write a whole plot?", ["It knows the plot in advance", "It predicts one character at a time, adds it, and predicts again", "It copies a real plot"], 1, "One step at a time: the same way large language models write, a token at a time.")),
]}

m4 = {"title": "More memory, more training", "goal": "By the end of this part you will have given the network a longer memory and trained it longer, and seen its loss go down and its words get more real.", "steps": [
    C("Give it a memory of 8 characters", "net.py", "An experiment: with 8 characters, it sees most of the word it is in.",
      "The CONTEXT line now says 8. The tab shows no white dot.", "CONTEXT = 3", "CONTEXT = 8"),
    R("Train with a longer memory", "net.py", "Compare the loss, then read the plots.", ex("net8"), "samples.txt",
      guess=("A memory of 8 characters instead of 3. What happens to the loss?", ["It goes down", "It goes up", "It stays the same"], 0, ex("net8_guess", ""))),
    C("Train twice as long", "net.py", "Another experiment: 8,000 steps instead of 4,000.",
      "The for line now says range(8000). The tab shows no white dot.", "for step in range(4000):", "for step in range(8000):"),
    R("Train it longer", "net.py", "Compare the loss and the plots again.", ex("net8k"), "samples.txt"),
]}

m45 = {"title": "Temperature: careful or bold", "goal": "By the end of this part you will have turned the network's boldness down and up, and seen what temperature does to its writing, without training it again.", "steps": [
    C("Make it careful", "net.py", "Temperature below 1 makes likely characters even likelier: safer, duller writing.",
      "The TEMPERATURE line now says 0.5. The tab shows no white dot.", "TEMPERATURE = 1.0", "TEMPERATURE = 0.5"),
    R("Write carefully", "net.py", "Read the plots: are they more like real English?", ex("t05"), "samples.txt",
      guess=("At temperature 0.5, what will the plots be like?", ["Wilder, with made-up words", "Safer: more real words, often the same ones"], 1, ex("t05_guess", ""))),
    C("Make it very careful", "net.py", "An experiment at the edge: temperature 0.2.",
      "The TEMPERATURE line now says 0.2. The tab shows no white dot.", "TEMPERATURE = 0.5", "TEMPERATURE = 0.2"),
    R("Write very carefully", "net.py", "Read the plots: what goes wrong?", ex("t02"), "samples.txt",
      guess=("At temperature 0.2, almost always the likeliest character. What will happen?", ["Perfect English", "It repeats itself: the likeliest words again and again"], 1, ex("t02_guess", ""))),
    C("Make it bold", "net.py", "Temperature above 1 gives unlikely characters more of a chance: wilder writing.",
      "The TEMPERATURE line now says 1.5. The tab shows no white dot.", "TEMPERATURE = 0.2", "TEMPERATURE = 1.5"),
    R("Write boldly", "net.py", "Read the plots aloud.", ex("t15"), "samples.txt",
      recall=("What does the temperature change?", ["How fast it trains", "How bold its picks are: low is safe and repetitive, high is wild", "How many characters it remembers"], 1, "It changes the chances before each pick, not what the model learned. The same setting is in ChatGPT and similar tools.")),
]}

m5 = {"title": "Do it again on new data: fake spam", "goal": "By the end of this part you will have used the same network on new text, with less help: it learns from 653 real spam texts and writes spam of its own.", "steps": [
    W("Load the spam texts", "spamgen.py", "New text: the spam messages from Spam Catcher's data. Can your network learn to write like a spammer?",
      "Some lines in colour, with words in place of the ___. The tab of spamgen.py shows no white dot.", SPAM1,
      "Only the spam messages, each once, in small letters. This time digits and ! are kept: spam is full of prices and phone numbers.",
      blanks=blank(SPAM1, ('spam = df[df["label"] == "spam"]["message"].drop_duplicates().str.lower()', 'spam = df[df["label"] == "___"]["message"].drop_duplicates().str.___()')),
      think="Which label do you keep? And which method makes every letter small?"),
    W("Make the examples and the network", "spamgen.py", "The same windows and the same network as for the plots, with a memory of 8.",
      "Some more lines in colour, with a number and a word in place of the ___. The tab shows no white dot.", SPAM2,
      "The same lines as in net.py. Look back at it if you need to.",
      blanks=blank(SPAM2, ('CONTEXT = 8', 'CONTEXT = ___'), ('loss_fn = nn.CrossEntropyLoss()', 'loss_fn = nn.___()')),
      think="What memory did the step's words ask for? And which loss picks one answer out of many?"),
    W("Train it and let it write", "spamgen.py", "3,000 training steps, then four fake spam texts at temperature 0.7.",
      "Some more lines in colour, with words in place of the ___. The tab shows no white dot.", SPAM3,
      "The training loop and the writing loop from net.py, together.",
      blanks=blank(SPAM3, ('    loss.backward()', '    loss.___()'), ('        i = torch.multinomial(chances, 1, generator=generator).item()', '        i = torch.___(chances, 1, generator=generator).item()')),
      think="Which method finds the directions? And which torch function picks one character with the given chances?"),
    R("Write fake spam", "spamgen.py", "Read them: do they sound like spam?", ex("spam"), "fake_spam.txt",
      guess=("Trained on only 653 spam texts. What will its spam be like?", ["Perfect copies of real spam", "Spam-like: prizes, calls and numbers, in broken words", "Random letters"], 1, ex("spam_guess", "")),
      recall=("What did you do again on the spam, with less help?", ["Trained a classifier", "Turned text into examples, trained a next-character network, and let it write", "Nothing new"], 1, "The same model, new text: it learns whatever it reads.")),
    C("Make the spammer bolder", "spamgen.py", "Your own experiment: temperature 1.2 instead of 0.7.",
      "The chances line now divides by 1.2. The tab shows no white dot.",
      "            chances = torch.softmax(model(torch.tensor([window]))[0] / 0.7, dim=0)", "            chances = torch.softmax(model(torch.tensor([window]))[0] / 1.2, dim=0)"),
    R("Write bolder spam", "spamgen.py", "Wilder?", ex("spam12"), "fake_spam.txt"),
]}

course = {
    "idea": {
        "title": "Write a Netflix Plot",
        "pitch": "Teach a computer to write: from counting which letter follows which to a neural network that predicts the next character, the idea behind ChatGPT, trained on 7,787 real Netflix plots.",
        "whyItFits": "Generative AI from the ground up, small enough to train on your Mac in seconds. You read its writing get better with each idea, and turn its boldness up and down yourself.",
        "skillsTaught": ["Text as characters", "A counting model and its loss", "Next-character prediction", "Embeddings", "Cross-entropy loss", "Temperature", "Generating text"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that clean 7,787 Netflix plots, write fake ones by counting, train a next-character network that beats the counts, explore memory, training length and temperature, and write fake spam.",
        "mock": {"blocks": [
            {"kind": "header", "label": "Write a Netflix Plot"},
            {"kind": "text", "label": "Plots written by counting"},
            {"kind": "chart", "label": "The network's loss"},
            {"kind": "text", "label": "Plots written by your network"},
            {"kind": "text", "label": "Fake spam"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m45, m5],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
