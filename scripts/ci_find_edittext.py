"""Centro do primeiro campo de texto (EditText) num dump do uiautomator: imprime "x y"."""
import re
import sys
import xml.etree.ElementTree as ET


def main(path):
    for node in ET.parse(path).iter("node"):
        if node.get("class") == "android.widget.EditText":
            m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
            if m:
                a, b, c, d = map(int, m.groups())
                print((a + c) // 2, (b + d) // 2)
                return


if __name__ == "__main__":
    main(sys.argv[1])
