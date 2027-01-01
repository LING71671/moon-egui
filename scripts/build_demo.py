"""Build the same Canvas bundle as the PowerShell and shell entry points."""

from pathlib import Path
from shutil import copyfile
from subprocess import run


def main():
    root = Path(__file__).resolve().parents[1]
    run(["moon", "build", "--target", "js", "--release"], cwd=root, check=True)
    bundle = Path("examples/canvas/canvas.js")
    copyfile(root / "_build/js/release/build" / bundle, root / bundle)


if __name__ == "__main__":
    main()
