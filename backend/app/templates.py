TEMPLATES: dict[str, dict[str, str]] = {
    "empty": {},
    "python": {
        "main.py": (
            "from greet import greet\n\n\n"
            "def main() -> None:\n"
            "    name = input(\"What is your name? \")\n"
            "    print(greet(name))\n\n\n"
            "if __name__ == \"__main__\":\n"
            "    main()\n"
        ),
        "greet.py": "def greet(name: str) -> str:\n    return f\"Hello, {name or 'world'}!\"\n",
        "README.md": "# Python project\n\nRun `main.py`. It imports `greet.py` and asks for your name in the terminal.\n",
    },
    "node": {
        "index.js": (
            "const readline = require(\"node:readline\");\n"
            "const { greet } = require(\"./lib/greet\");\n\n"
            "const rl = readline.createInterface({ input: process.stdin, output: process.stdout });\n"
            "rl.question(\"What is your name? \", (name) => {\n"
            "  console.log(greet(name));\n"
            "  rl.close();\n"
            "});\n"
        ),
        "lib/greet.js": "function greet(name) {\n  return `Hello, ${name || \"world\"}!`;\n}\n\nmodule.exports = { greet };\n",
        "README.md": "# Node.js project\n\nRun `index.js`. It uses `lib/greet.js` and asks for your name in the terminal.\n",
    },
    "typescript": {
        "main.ts": (
            "import { greet } from \"./greet.ts\";\n\n"
            "const names: string[] = [\"Ada\", \"Linus\", \"Grace\"];\n"
            "for (const name of names) {\n"
            "  console.log(greet(name));\n"
            "}\n"
        ),
        "greet.ts": "export function greet(name: string): string {\n  return `Hello, ${name}!`;\n}\n",
        "README.md": "# TypeScript project\n\nRun `main.ts`. Types are stripped by Node.js, so use type-only syntax (no enums or namespaces).\n",
    },
    "java": {
        "Main.java": (
            "import java.util.Scanner;\n\n"
            "public class Main {\n"
            "    public static void main(String[] args) {\n"
            "        Scanner in = new Scanner(System.in);\n"
            "        System.out.print(\"What is your name? \");\n"
            "        System.out.flush();\n"
            "        String name = in.hasNextLine() ? in.nextLine() : \"\";\n"
            "        System.out.println(Greeter.greet(name));\n"
            "    }\n"
            "}\n"
        ),
        "Greeter.java": (
            "public class Greeter {\n"
            "    public static String greet(String name) {\n"
            "        return \"Hello, \" + (name.isBlank() ? \"world\" : name) + \"!\";\n"
            "    }\n"
            "}\n"
        ),
        "README.md": "# Java project\n\nRun `Main.java`. Every `.java` file in the project is compiled together.\n",
    },
    "cpp": {
        "main.cpp": (
            "#include <iostream>\n#include <string>\n#include \"greet.h\"\n\n"
            "int main() {\n"
            "    std::string name;\n"
            "    std::cout << \"What is your name? \" << std::flush;\n"
            "    std::getline(std::cin, name);\n"
            "    std::cout << greet(name) << std::endl;\n"
            "    return 0;\n"
            "}\n"
        ),
        "greet.h": "#pragma once\n#include <string>\n\nstd::string greet(const std::string& name);\n",
        "greet.cpp": (
            "#include \"greet.h\"\n\n"
            "std::string greet(const std::string& name) {\n"
            "    return \"Hello, \" + (name.empty() ? std::string(\"world\") : name) + \"!\";\n"
            "}\n"
        ),
        "README.md": "# C++ project\n\nRun `main.cpp`. Every `.cpp` file in the project is compiled and linked together.\n",
    },
    "go": {
        "main.go": (
            "package main\n\n"
            "import (\n\t\"bufio\"\n\t\"fmt\"\n\t\"os\"\n\t\"strings\"\n)\n\n"
            "func main() {\n"
            "\tfmt.Print(\"What is your name? \")\n"
            "\tname, _ := bufio.NewReader(os.Stdin).ReadString('\\n')\n"
            "\tfmt.Println(greet(strings.TrimSpace(name)))\n"
            "}\n"
        ),
        "greet.go": (
            "package main\n\n"
            "func greet(name string) string {\n"
            "\tif name == \"\" {\n\t\tname = \"world\"\n\t}\n"
            "\treturn \"Hello, \" + name + \"!\"\n"
            "}\n"
        ),
        "README.md": "# Go project\n\nRun `main.go`. All `.go` files in the same folder are built together as package main.\n",
    },
}
