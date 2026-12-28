# Makes the two fonts the official character sheet is filled in with, from Alegreya Sans (SIL Open Font License).
# Its digits stand on the line from the start, and ligatures and kerning are gone: PDF writers note down the widths of plain letters only.
#   pip install fonttools; python tools/pens.py
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset
root = Path(__file__).resolve().parent.parent
src = root / "node_modules/@expo-google-fonts/alegreya-sans"
for weight, name in [("500Medium", "pen"), ("800ExtraBold", "pen-bold")]:
	font = TTFont(src / weight / f"AlegreyaSans_{weight}.ttf")
	gsub = font["GSUB"].table
	swap = {}
	for rec in gsub.FeatureList.FeatureRecord:
		if rec.FeatureTag == "lnum":
			for i in rec.Feature.LookupListIndex:
				for st in gsub.LookupList.Lookup[i].SubTable:
					swap.update(getattr(getattr(st, "ExtSubTable", st), "mapping", {}))
	for table in font["cmap"].tables:
		for code, glyph in list(table.cmap.items()):
			if glyph in swap: table.cmap[code] = swap[glyph]
	o = subset.Options(layout_features=[], name_IDs=["*"], notdef_outline=True, hinting=False, glyph_names=False)
	o.drop_tables += ["GSUB", "GPOS", "GDEF", "DSIG"]
	s = subset.Subsetter(o)
	s.populate(unicodes=[c for c in font.getBestCmap() if c < 0x2E80])
	s.subset(font)
	(root / "ui/src/sheet/pens").mkdir(exist_ok=True)
	font.save(root / f"ui/src/sheet/pens/{name}.ttf")
	print(name, len(swap), "digits,", (root / f"ui/src/sheet/pens/{name}.ttf").stat().st_size, "bytes")
