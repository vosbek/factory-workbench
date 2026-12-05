"""Measured pilot figures. Install matplotlib==3.10.8 in .factory/chart-venv."""
import json
import sys
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch
from matplotlib.ticker import MaxNLocator

folder = Path(sys.argv[1])
report = json.loads((folder / "chart-input.json").read_text(encoding="utf-8"))
teal, amber, ink, gray, paper = "#087e84", "#a85d12", "#173042", "#647787", "#f8fafb"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 11, "text.color": ink,
                     "axes.labelcolor": ink, "xtick.color": ink, "ytick.color": ink,
                     "axes.spines.top": False, "axes.spines.right": False,
                     "svg.fonttype": "none", "figure.facecolor": "white"})

def save(fig, name):
    fig.savefig(folder / f"{name}.svg", bbox_inches="tight")
    fig.savefig(folder / f"{name}.png", bbox_inches="tight", dpi=180)
    plt.close(fig)

labels, passed, failed = [], [], []
for run in report["runs"]:
    for attempt in range(1, run["attempts"] + 1):
        checks = [c for c in run["checks"] if c["attempt"] == attempt]
        labels.append(f'{run["id"].title()}\nAttempt {attempt}')
        passed.append(sum(c["exitCode"] == 0 for c in checks))
        failed.append(sum(c["exitCode"] != 0 for c in checks))
fig, ax = plt.subplots(figsize=(6.2, 3.8), layout="constrained")
x = list(range(len(labels)))
ax.bar([i-.18 for i in x], passed, width=.34, color=teal, label="Pass")
ax.bar([i+.18 for i in x], failed, width=.34, color=amber, label="Fail", hatch="//")
for i, (p, f) in enumerate(zip(passed, failed)):
    ax.text(i-.18, p+.06, str(p), ha="center", fontsize=10)
    ax.text(i+.18, f+.06, str(f), ha="center", fontsize=10)
ax.set_xticks(x, labels)
ax.set_ylim(0, max(passed+failed+[1])+.8)
ax.set_ylabel("Executed check commands")
ax.yaxis.set_major_locator(MaxNLocator(integer=True))
ax.legend(frameon=False, loc="upper right")
ax.grid(axis="y", alpha=.15)
ax.set_axisbelow(True)
save(fig, "checks")

stages = ["intent", "impact", "implement", "verify"]
fig, ax = plt.subplots(figsize=(6.2, 3.8), layout="constrained")
for i, run in enumerate(report["runs"]):
    values = [sum(e["details"].get("durationMs", 0) for e in report["events"]
                  if e["runId"] == run["id"] and e["stage"] == s and e["type"] == "stage.exited") for s in stages]
    ax.bar([j+(i-1)*.24 for j in range(len(stages))], values, width=.22,
           label=run["id"].title(), color=[teal, amber, gray][i], hatch=[None, "//", ".."][i])
ax.set_xticks(range(len(stages)), [s.title() for s in stages])
ax.set_ylim(bottom=0)
ax.set_ylabel("Observed milliseconds (all attempts)")
ax.legend(frameon=False)
ax.grid(axis="y", alpha=.15)
ax.set_axisbelow(True)
save(fig, "stage-time")

fig, ax = plt.subplots(figsize=(13, 5.7), layout="constrained")
ax.set_xlim(-.1, 13)
ax.set_ylim(-.35, 5.3)
ax.axis("off")
ax.text(0, 5.05, "THE FACTORY LOOP / THREE LOCAL EXERCISES", fontsize=12, weight="bold", color=teal)
ax.text(0, 4.7, "Evidence drives the next step. The fence limits the action.", fontsize=17, weight="bold")
cols = [2.65, 4.65, 6.65, 8.65, 10.65]

def box(x, y, title, subtitle, color):
    patch=FancyBboxPatch((x, y), 1.7, .7, boxstyle="round,pad=0.07,rounding_size=0.07", facecolor=paper, edgecolor=color, linewidth=1.7)
    ax.add_patch(patch)
    ax.text(x+.85, y+.44, title, ha="center", va="center", fontsize=10, weight="bold", color=color)
    ax.text(x+.85, y+.16, subtitle, ha="center", va="center", fontsize=8, color=ink)

for y, run in zip([3.45, 2.0, .55], report["runs"]):
    name={"clean":"01 / CLEAN", "repair":"02 / REPAIR", "fence":"03 / FENCE"}[run["id"]]
    ax.text(0, y+.48, name, fontsize=13, weight="bold")
    ax.text(0, y+.17, f'{run["attempts"]} attempt(s)', fontsize=10, color=gray)
    for i, stage in enumerate(["intent", "impact", "implement", "verify", "handoff"]):
        if run["id"] == "fence":
            subtitle = ["recorded", "recorded", "write blocked", "not run", "not reached"][i]
            color = amber if i==2 else gray
        else:
            subtitle = "owner pending" if i==4 else "passed"
            color = amber if i==4 else teal
        box(cols[i], y, stage.title(), subtitle, color)
        if i<4:
            ax.annotate("", xy=(cols[i+1]-.1, y+.35), xytext=(cols[i]+1.8, y+.35), arrowprops={"arrowstyle":"->", "color":gray})
    if run["id"]=="repair":
        ax.annotate("", xy=(cols[2]+.4, y-.23), xytext=(cols[3]+1.2, y-.23), arrowprops={"arrowstyle":"->", "color":amber, "connectionstyle":"angle,angleA=0,angleB=90,rad=10"})
        ax.text(cols[2]+.7, y-.52, "Attempt 1 failed → scripted repair → fresh checks", fontsize=10, color=amber)
ax.text(0, -.22, "Real pinned source and checks · injected fault · controller write guard · human review remains pending", fontsize=10, color=gray)
save(fig, "infographic")
print("Rendered 3 SVG figures and 3 PNG figures from recorded run data.")
