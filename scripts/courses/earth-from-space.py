# Builds src/core/courses/earth-from-space.json. Run: python3 build.py <out.json> [expects.json]
import sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *  # W, G, R, C, blank, ex

DATA = '''
import json
import torch
from torch import nn
from torchvision import datasets, transforms

torch.manual_seed(0)
TRAIN = 3000
data = datasets.EuroSAT("data", transform=transforms.ToTensor())
order = torch.randperm(len(data), generator=torch.Generator().manual_seed(0))
train_x = torch.stack([data[i][0] for i in order[:TRAIN]])
train_y = torch.tensor([data[i][1] for i in order[:TRAIN]])
test_x = torch.stack([data[i][0] for i in order[3000:4000]])
test_y = torch.tensor([data[i][1] for i in order[3000:4000]])
print(f"{len(train_x)} pictures to learn from, {len(test_x)} to test on")
'''
LOOK = '''
import matplotlib.pyplot as plt
from torchvision import datasets

data = datasets.EuroSAT("data")
fig, axes = plt.subplots(2, 5, figsize=(12, 5))
for kind in range(10):
    picture, label = data[data.targets.index(kind)]
    ax = axes.flat[kind]
    ax.imshow(picture)
    ax.set_title(data.classes[label], fontsize=9)
    ax.axis("off")
plt.savefig("kinds.png")
print(f"Each picture is {picture.size[0]} by {picture.size[1]} pixels, in colour")
'''
NUMBERS = '''
from torchvision import transforms

tensor = transforms.ToTensor()(data[0][0])
print(f"As numbers: {tuple(tensor.shape)}, from {tensor.min():.2f} to {tensor.max():.2f}")
print(tensor[:, 0, :4])
'''
COUNT = '''
from collections import Counter

counts = Counter(data.targets)
for kind in range(10):
    print(f"{data.classes[kind]}: {counts[kind]}")
'''
MODEL = '''
model = nn.Sequential(
    nn.Conv2d(3, 16, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
    nn.Conv2d(16, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
    nn.Flatten(), nn.Linear(32 * 16 * 16, 64), nn.ReLU(), nn.Linear(64, 10),
)
loss_fn = nn.CrossEntropyLoss()
optimizer = torch.optim.Adam(model.parameters(), lr=0.001)
'''
LOOP = '''
for epoch in range(10):
    shuffle = torch.randperm(len(train_x))
    for i in range(0, len(train_x), 64):
        batch = shuffle[i:i + 64]
        loss = loss_fn(model(train_x[batch]), train_y[batch])
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
    with torch.no_grad():
        right = (model(test_x).argmax(1) == test_y).float().mean().item() * 100
    print(f"Epoch {epoch + 1}: {right:.1f}% right on the test pictures")
json.dump({"scratch_accuracy": round(right, 1)}, open("scratch.json", "w"))
'''
RESNET = '''
from torchvision import models

weights = models.ResNet18_Weights.DEFAULT
resnet = models.resnet18(weights=weights)
resnet.fc = nn.Identity()
resnet.eval()
normalize = transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
print("Loaded ResNet18, trained on 1.2 million photos")
'''
FEATURES = '''
def features(pictures):
    with torch.no_grad():
        parts = [resnet(normalize(pictures[i:i + 200])) for i in range(0, len(pictures), 200)]
    return torch.cat(parts).numpy()

train_f = features(train_x)
test_f = features(test_x)
print(f"Each picture is now {train_f.shape[1]} numbers")
'''
CLASSIFY = '''
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score

classifier = LogisticRegression(max_iter=3000)
classifier.fit(train_f, train_y.numpy())
guesses = classifier.predict(test_f)
right = accuracy_score(test_y.numpy(), guesses) * 100
print(f"Pretrained features: {right:.1f}% right on the test pictures")
json.dump({"transfer_accuracy": round(right, 1)}, open("transfer.json", "w"))
'''
MIX = '''
import pandas as pd
from sklearn.metrics import confusion_matrix

pd.set_option("display.max_columns", 12, "display.width", 250)
names = [name[:8] for name in data.classes]
table = pd.DataFrame(confusion_matrix(test_y.numpy(), guesses), index=names, columns=names)
print(table)
table.to_csv("mixups.csv")
'''
SHOW = '''
import matplotlib.pyplot as plt

fig, axes = plt.subplots(2, 6, figsize=(14, 5))
for k, ax in enumerate(axes.flat):
    ax.imshow(test_x[k].permute(1, 2, 0))
    real, guess = data.classes[test_y[k]], data.classes[guesses[k]]
    ax.set_title(f"{guess}\\n(really {real})" if guess != real else guess, fontsize=8, color="black" if guess == real else "red")
    ax.axis("off")
plt.savefig("guesses.png")
'''
FILTERS = '''
first = resnet.conv1.weight.detach()
first = (first - first.min()) / (first.max() - first.min())
fig, axes = plt.subplots(4, 8, figsize=(8, 4))
for k, ax in enumerate(axes.flat):
    ax.imshow(first[k].permute(1, 2, 0))
    ax.axis("off")
plt.savefig("filters.png")
print(f"ResNet18's first layer has {first.shape[0]} filters of {first.shape[2]} by {first.shape[3]} pixels")
'''
CLOTHES1 = '''
import torch
from torch import nn
from torchvision import datasets, transforms, models
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score

look = transforms.Compose([transforms.Resize(64), transforms.Grayscale(3), transforms.ToTensor()])
train = datasets.FashionMNIST("data", train=True, download=True, transform=look)
test = datasets.FashionMNIST("data", train=False, download=True, transform=look)
train_x = torch.stack([train[i][0] for i in range(3000)])
train_y = torch.tensor([train[i][1] for i in range(3000)])
test_x = torch.stack([test[i][0] for i in range(1000)])
test_y = torch.tensor([test[i][1] for i in range(1000)])
print(f"{len(train_x)} clothes pictures to learn from, made 64 by 64 and in 3 colours")
'''
CLOTHES2 = '''
resnet = models.resnet18(weights=models.ResNet18_Weights.DEFAULT)
resnet.fc = nn.Identity()
resnet.eval()
normalize = transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
with torch.no_grad():
    train_f = torch.cat([resnet(normalize(train_x[i:i + 200])) for i in range(0, 3000, 200)]).numpy()
    test_f = torch.cat([resnet(normalize(test_x[i:i + 200])) for i in range(0, 1000, 200)]).numpy()
classifier = LogisticRegression(max_iter=3000)
classifier.fit(train_f, train_y.numpy())
right = accuracy_score(test_y.numpy(), classifier.predict(test_f)) * 100
print(f"Clothes with pretrained features: {right:.1f}% right")
with open("clothes_score.txt", "w") as f:
    f.write(f"{right:.1f}\\n")
'''

m1 = {"title": "Get the satellite pictures", "goal": "By the end of this part you will have 27,000 real satellite pictures of Europe in your folder, and you will have seen the 10 kinds of land they show.", "steps": [
    G("Write the download script", "fetch_data.py", "The pictures are big, so they are downloaded once into a folder called data. Every later script reads them from there.", "fetch_data.py is in your folder, with 7 lines.",
      '''
from torchvision import datasets

print("Downloading 27,000 satellite pictures (about 90 MB)...")
data = datasets.EuroSAT("data", download=True)
print(f"{len(data)} pictures of {len(data.classes)} kinds: {data.classes}")
with open("classes.txt", "w") as f:
    f.write("\\n".join(data.classes))
''',
      "EuroSAT: pictures taken by the European Space Agency's Sentinel-2 satellite, each 640 metres by 640 metres of land, sorted by researchers into 10 kinds. torchvision, the picture library of PyTorch, downloads and unpacks them for you."),
    R("Download the pictures", "fetch_data.py", "It takes about half a minute. Then the pictures are in the data folder.", ex("fetch"), "classes.txt"),
    W("Look at one picture of each kind", "look.py", "Before a model, your eyes: one picture of each kind of land, side by side.",
      "Some lines in colour, with a word in place of the ___. The tab of look.py shows no white dot.", LOOK,
      "`data.targets` is the kind of each picture, as a number. `data.targets.index(kind)` is the first picture of that kind. `plt.subplots(2, 5)` makes 10 small pictures in 2 rows; `imshow` draws one in each.",
      blanks=blank(LOOK, ('    ax.imshow(picture)', '    ax.___(picture)')),
      think="Which matplotlib method draws a picture (an image)?"),
    R("See the 10 kinds", "look.py", "Could you tell them apart?", ex("look"), "kinds.png",
      look="Ten small squares: fields in stripes, dark forest, a highway's grey line, factory roofs, houses, a river, a blue lake. Some, like pasture and herbaceous vegetation, look much alike.",
      guess=("Each picture shows 640 by 640 metres of land. How many pixels do you think it has?", ["64 by 64", "640 by 640", "6,400 by 6,400"], 0, ex("look_guess", ""))),
    W("See a picture as numbers", "look.py", "A computer sees no forest: it sees numbers. Turn one picture into a tensor and look.",
      "Some more lines in colour. The tab shows no white dot.", NUMBERS,
      "`ToTensor()` turns a picture into 3 layers (red, green, blue) of 64 × 64 numbers from 0 to 1. `tensor[:, 0, :4]` is the first 4 pixels of the top row, in all 3 colours."),
    R("See the numbers", "look.py", "Read the shape and the first pixels.", ex("numbers"), "kinds.png"),
    W("Count the pictures of each kind", "look.py", "A baseline needs the counts: if one kind were most of the pictures, always guessing it would score well.",
      "Some more lines in colour. The tab shows no white dot.", COUNT,
      "`Counter` counts how many times each kind's number is in the list."),
    R("Count the kinds", "look.py", "Are the kinds about even?", ex("count"), "kinds.png"),
]}

m2 = {"title": "A network from scratch", "goal": "By the end of this part you will have trained your own picture network on 3,000 satellite pictures, and seen how far it gets in 10 rounds: about 68%.", "steps": [
    G("Load 3,000 pictures to learn from", "net.py", "The same 3,000 pictures to learn from and 1,000 to test on, in every script, chosen by a fixed shuffle.", "net.py is in your folder, with 14 lines.", DATA,
      "`transforms.ToTensor()` turns each picture into a tensor of 3 × 64 × 64 numbers from 0 to 1 (red, green, blue). `torch.randperm` with a fixed seed shuffles the 27,000 the same way every time: the first 3,000 train, the next 1,000 test."),
    W("Build a picture network", "net.py", "Two layers of filters find edges and patterns; pooling makes the picture smaller each time; then a small network decides among the 10 kinds.",
      "Some lines in colour, with a number in place of the ___. The tab shows no white dot.", MODEL,
      "`nn.Conv2d(3, 16, 3)` slides 16 filters of 3 × 3 over the 3 colours. `MaxPool2d(2)` halves the size: 64 → 32 → 16. So the second layer's 32 filters give 32 × 16 × 16 numbers to the last layers.",
      blanks=blank(MODEL, ('    nn.Flatten(), nn.Linear(32 * 16 * 16, 64), nn.ReLU(), nn.Linear(64, 10),', '    nn.Flatten(), nn.Linear(32 * 16 * 16, 64), nn.ReLU(), nn.Linear(64, ___),')),
      think="How many kinds of land must the last layer choose among?", search="nn.Conv2d"),
    W("Train it for 10 rounds", "net.py", "Each round (epoch) goes through the 3,000 pictures in batches of 64, and then scores the test pictures.",
      "Some more lines in colour, with words in place of the ___. The tab shows no white dot.", LOOP,
      "The four lines of every training step, as always. `argmax(1)` is the kind with the highest score for each picture.",
      blanks=blank(LOOP, ('        loss.backward()', '        loss.___()'), ('        optimizer.step()', '        optimizer.___()')),
      think="Which two methods find the directions and move the weights?"),
    R("Train your network", "net.py", "Watch the score climb, round by round. It takes about a minute.", ex("scratch"), "scratch.json",
      guess=("Your network sees 3,000 pictures, 10 times. How often will it be right on the test pictures?", ["About 30%", "About 68%", "About 99%"], 1, ex("scratch_guess", ""))),
    C("Take bigger steps", "net.py", "An experiment: a learning rate 10 times bigger. Faster learning?",
      "The optimizer line now says lr=0.01. The tab shows no white dot.",
      "optimizer = torch.optim.Adam(model.parameters(), lr=0.001)", "optimizer = torch.optim.Adam(model.parameters(), lr=0.01)"),
    R("Train with bigger steps", "net.py", "Compare the rounds with the run before.", ex("scratch_lr"), "scratch.json"),
    C("Put the step size back", "net.py", "Back to the learning rate that worked.",
      "The optimizer line says lr=0.001 again. The tab shows no white dot.",
      "optimizer = torch.optim.Adam(model.parameters(), lr=0.01)", "optimizer = torch.optim.Adam(model.parameters(), lr=0.001)"),
]}

m3 = {"title": "Borrow a trained eye", "goal": "By the end of this part you will have used ResNet18, a network trained on 1.2 million photos, to turn each satellite picture into 512 numbers, and trained a simple model on those numbers: far better than your network.", "steps": [
    G("Load the same pictures", "transfer.py", "The same 3,000 and 1,000 pictures as in net.py.", "transfer.py is in your folder, with 14 lines.", DATA,
      "The same lines as at the top of net.py."),
    G("Load ResNet18", "transfer.py", "ResNet18 learned to see from 1.2 million photos of dogs, cars, cups and more. Its last layer chooses among those 1,000 things; take it off, and the rest describes any picture as 512 numbers.", "Eight more lines, pasted. The tab shows no white dot.", RESNET,
      "`models.resnet18(weights=...)` downloads the trained network (about 45 MB, once). `resnet.fc = nn.Identity()` takes off its last layer. `eval()` puts it in testing mode. `Normalize` gives the pictures the same colour scale as the photos it learned from."),
    W("Turn each picture into 512 numbers", "transfer.py", "The trained network looks at each picture and gives the 512 numbers it would have used to decide. These are its features: what it sees.",
      "Some lines in colour, with a word in place of the ___. The tab shows no white dot.", FEATURES,
      "`features` runs the pictures through ResNet18 in groups of 200 (all at once would fill the memory), with no training (`no_grad`). `torch.cat` joins the groups, and `.numpy()` makes them a table for scikit-learn.",
      blanks=blank(FEATURES, ('    return torch.cat(parts).numpy()', '    return torch.___(parts).numpy()')),
      think="Which torch function joins a list of tensors into one?"),
    W("Train a simple model on the features", "transfer.py", "The hard part, seeing, is borrowed. What is left is easy: a logistic regression that learns which features mean forest, river or highway.",
      "Some more lines in colour, with words in place of the ___. The tab shows no white dot.", CLASSIFY,
      "`LogisticRegression` gives each of the 512 numbers a weight for each kind of land. `max_iter=3000` gives it time to finish.",
      blanks=blank(CLASSIFY, ('classifier.fit(train_f, train_y.numpy())', 'classifier.___(train_f, train_y.numpy())'), ('right = accuracy_score(test_y.numpy(), guesses) * 100', 'right = ___(test_y.numpy(), guesses) * 100')),
      think="Which method trains? And which function gives the share of right guesses?", search="transfer learning"),
    R("Borrow the trained eye", "transfer.py", "Compare with your network from scratch. It takes about a minute.", ex("transfer"), "transfer.json",
      guess=("Your own network got about 68%. With ResNet18's features and a simple model, how often will it be right?", ["About the same", "About 88%", "About 40%: photos of dogs don't help with fields"], 1, ex("transfer_guess", "")),
      recall=("What is transfer learning?", ["Moving files between computers", "Using what a network learned on one big task as the start for another task", "Training two networks at once"], 1, "ResNet18 learned to see edges, textures and shapes from millions of photos. Those help with satellite pictures too.")),
]}

m4 = {"title": "What it sees, and what it mixes up", "goal": "By the end of this part you will have read which kinds of land it mixes up, seen its guesses on real pictures, and looked at the first filters ResNet18 learned.", "steps": [
    W("Count the mix-ups", "transfer.py", "A confusion matrix: each real kind (a row) and how its test pictures were guessed (the columns).",
      "Some more lines in colour. The tab shows no white dot.", MIX,
      "The names are cut to 8 letters so the table fits. Right guesses are on the diagonal. The last line keeps the table as a file."),
    R("Read the mix-ups", "transfer.py", "Which pairs get mixed up?", ex("mix"), "mixups.csv",
      guess=("Which two kinds do you think it mixes up the most?", ["Forest and SeaLake", "Highway and River", "Residential and Industrial"], 1, ex("mix_guess", ""))),
    W("Draw its guesses", "transfer.py", "12 test pictures with the guess on top; a wrong guess in red, with the real kind under it.",
      "Some more lines in colour. The tab shows no white dot.", SHOW,
      "`permute(1, 2, 0)` turns 3 × 64 × 64 into 64 × 64 × 3, the order imshow wants."),
    R("See its guesses", "transfer.py", "Look at the red ones: would you have got them right?", ex("show"), "guesses.png",
      look="Twelve pictures with their guesses: most in black (right). A red title gives the guess and, under it, the real kind: usually two kinds that look alike from above."),
    W("Look at the first filters it learned", "transfer.py", "ResNet18's first layer has 64 filters of 7 × 7 pixels, learned from photos. Draw 32 of them.",
      "Some more lines in colour. The tab shows no white dot.", FILTERS,
      "`resnet.conv1.weight` holds the first layer's filters. They are put on a 0-to-1 scale to be drawn as colours."),
    R("See the filters", "transfer.py", "What do the filters look for?", ex("filters"), "filters.png",
      look="Small squares of stripes in many directions, and patches of one colour, and some almost plain grey: edge finders and colour finders. Every picture network learns filters like these first, for photos and for satellites."),
]}

m5 = {"title": "When you have only a few pictures", "goal": "By the end of this part you will have trained both ways on only 300 pictures, and seen why borrowing a trained eye matters most when you have little data.", "steps": [
    C("Learn from 300 pictures, borrowing", "transfer.py", "An experiment: one tenth of the pictures to learn from.",
      "The TRAIN line now says 300. The tab shows no white dot.", "TRAIN = 3000", "TRAIN = 300"),
    R("Borrow with 300 pictures", "transfer.py", "Compare with 3,000.", ex("transfer300"), "mixups.csv",
      guess=("With only 300 pictures to learn from, what happens to the borrowed eye?", ["It falls to about 30%", "It stays high, about 85%"], 1, ex("transfer300_guess", ""))),
    C("Learn from 300 pictures, from scratch", "net.py", "The same experiment for your own network.",
      "The TRAIN line now says 300. The tab shows no white dot.", "TRAIN = 3000", "TRAIN = 300"),
    R("Train from scratch with 300 pictures", "net.py", "Compare with the borrowed eye on 300 pictures.", ex("scratch300"), "scratch.json",
      guess=("Your own network, with only 300 pictures. How will it do?", ["About 68%, as before", "About 40%"], 1, ex("scratch300_guess", "")),
      recall=("When does transfer learning help the most?", ["When you have millions of pictures", "When you have few pictures of your own: the borrowed network already knows how to see", "Never with satellites"], 1, "A network from scratch must learn to see from your few pictures. A borrowed one only learns what its features mean for your task.")),
    C("Back to 3,000 pictures", "net.py", "Put the training set back for the next experiment.",
      "The TRAIN line says 3000 again. The tab shows no white dot.", "TRAIN = 300", "TRAIN = 3000"),
    C("Train for 20 rounds", "net.py", "Can your own network catch up with more training?",
      "The for epoch line now says range(20). The tab shows no white dot.", "for epoch in range(10):", "for epoch in range(20):"),
    R("Train 20 rounds", "net.py", "Does it catch up with the borrowed eye? It takes about 2 minutes.", ex("scratch20"), "scratch.json"),
]}

m6 = {"title": "Do it again on new data: clothes", "goal": "By the end of this part you will have used a borrowed eye on new pictures, with less help: 3,000 small photos of clothes.", "steps": [
    W("Load the clothes pictures", "clothes.py", "New pictures: small grey photos of clothes, made 64 × 64 and in 3 colour channels, so ResNet18 can read them.",
      "Some lines in colour, with numbers in place of the ___. The tab of clothes.py shows no white dot.", CLOTHES1,
      "Fashion-MNIST: small grey photos of ten kinds of clothes. `Resize(64)` makes them bigger, `Grayscale(3)` copies the grey into red, green and blue.",
      blanks=blank(CLOTHES1, ('look = transforms.Compose([transforms.Resize(64), transforms.Grayscale(3), transforms.ToTensor()])', 'look = transforms.Compose([transforms.Resize(___), transforms.Grayscale(___), transforms.ToTensor()])')),
      think="How many pixels wide were the satellite pictures? And how many colour channels does ResNet18 expect?"),
    W("Borrow the eye for clothes", "clothes.py", "The same steps as for the satellites: ResNet18 without its last layer, features, a logistic regression.",
      "Some more lines in colour, with words in place of the ___. The tab shows no white dot.", CLOTHES2,
      "Everything you did in transfer.py, in one place.",
      blanks=blank(CLOTHES2, ('resnet.fc = nn.Identity()', 'resnet.fc = nn.___()'), ('classifier.fit(train_f, train_y.numpy())', 'classifier.___(train_f, train_y.numpy())')),
      think="What replaces the last layer, so the network gives its features? And which method trains?"),
    R("Sort the clothes", "clothes.py", "Compare with the satellites.", ex("clothes"), "clothes_score.txt",
      guess=("ResNet18 learned from colour photos. How will its eye do on small grey clothes pictures?", ["Badly: about 30%", "Well: about 84%"], 1, ex("clothes_guess", "")),
      recall=("What did you do again on the clothes, with less help?", ["Trained a network from scratch", "Borrowed a trained network's features and trained a simple model on them", "Nothing new"], 1, "Transfer learning on new pictures: the same borrowed eye, a new task.")),
]}

course = {
    "idea": {
        "title": "See the Earth from Space",
        "pitch": "Teach a computer to recognise forests, rivers, highways and towns in 27,000 real satellite pictures: first with your own network, then by borrowing the eye of one trained on 1.2 million photos.",
        "whyItFits": "Real pictures from the European Space Agency's satellites, and the trick behind most picture AI today: transfer learning. With only 300 pictures, a borrowed eye still gets 85%, where a network from scratch gets 38.5%.",
        "skillsTaught": ["Pictures as tensors", "A convolutional network from scratch", "Transfer learning with ResNet18", "Features", "Confusion matrices for pictures", "Why small data needs a borrowed eye"],
        "estimatedHours": 3,
        "finishedLooksLike": "Python scripts that download 27,000 satellite pictures, train a picture network from scratch (67.8%), borrow ResNet18's eye (88.4%), show its mix-ups, guesses and first filters, compare both on 300 pictures, and sort clothes the same way.",
        "mock": {"blocks": [
            {"kind": "header", "label": "See the Earth from Space"},
            {"kind": "chart", "label": "The 10 kinds of land"},
            {"kind": "table", "label": "From scratch against borrowed"},
            {"kind": "chart", "label": "Its guesses"},
            {"kind": "chart", "label": "ResNet18's first filters"},
        ]},
        "stack": "ml",
    },
    "milestones": [m1, m2, m3, m4, m5, m6],
}
json.dump(course, open(sys.argv[1], "w"), indent=1, ensure_ascii=False)
print(sum(len(m["steps"]) for m in course["milestones"]), "steps")
