from typing import List, Dict


def analyze_java(content: str) -> List[Dict]:
    results = []
    try:
        import javalang
    except ImportError:
        return [
            {
                "line_number": 1,
                "issue_type": "parse_error",
                "message": "javalang library is not installed; Java analysis is unavailable.",
            }
        ]

    try:
        tree = javalang.parse.parse(content)
    except javalang.parser.JavaSyntaxError as e:
        return [{"line_number": 1, "issue_type": "syntax_error", "message": f"Java syntax error: {e}"}]
    except Exception as e:
        return [{"line_number": 1, "issue_type": "parse_error", "message": f"Parse error: {e}"}]

    lines = content.split("\n")

    for _, method in tree.filter(javalang.tree.MethodDeclaration):
        start_line = method.position.line if method.position else 1

        length = _estimate_method_length(lines, start_line)
        if length > 50:
            results.append(
                {
                    "line_number": start_line,
                    "issue_type": "long_function",
                    "message": (
                        f"Method '{method.name}' is approximately {length} lines long. "
                        "Consider splitting it into smaller methods."
                    ),
                }
            )

        complexity = _java_complexity(method, javalang)
        if complexity > 10:
            results.append(
                {
                    "line_number": start_line,
                    "issue_type": "high_complexity",
                    "message": (
                        f"Method '{method.name}' has cyclomatic complexity {complexity}. "
                        "Consider simplifying the control flow."
                    ),
                }
            )

        depth = _java_nesting_depth(method, javalang)
        if depth > 4:
            results.append(
                {
                    "line_number": start_line,
                    "issue_type": "deep_nesting",
                    "message": (
                        f"Method '{method.name}' has nesting depth {depth}. "
                        "Consider extracting deeply nested logic."
                    ),
                }
            )

    results.extend(_check_duplicates(lines))
    return results


def _estimate_method_length(lines: List[str], start_line: int) -> int:
    brace_count = 0
    started = False
    length = 0
    for line in lines[start_line - 1 :]:
        brace_count += line.count("{") - line.count("}")
        if "{" in line:
            started = True
        if started:
            length += 1
        if started and brace_count <= 0:
            break
    return length


def _java_complexity(method, javalang) -> int:
    complexity = 1
    branching = (
        javalang.tree.IfStatement,
        javalang.tree.ForStatement,
        javalang.tree.WhileStatement,
        javalang.tree.DoStatement,
        javalang.tree.SwitchStatement,
        javalang.tree.CatchClause,
    )
    for _, node in method:
        if isinstance(node, branching):
            complexity += 1
    return complexity


def _java_nesting_depth(node, javalang, depth: int = 0) -> int:
    nesting_types = (
        javalang.tree.IfStatement,
        javalang.tree.ForStatement,
        javalang.tree.WhileStatement,
        javalang.tree.DoStatement,
        javalang.tree.TryStatement,
        javalang.tree.SwitchStatement,
    )

    max_depth = depth
    if not hasattr(node, "children"):
        return depth

    for child in node.children:
        if child is None:
            continue
        items = child if isinstance(child, list) else [child]
        for item in items:
            if not isinstance(item, javalang.tree.Node):
                continue
            next_depth = depth + 1 if isinstance(item, nesting_types) else depth
            max_depth = max(max_depth, _java_nesting_depth(item, javalang, next_depth))

    return max_depth


def _check_duplicates(lines: List[str]) -> List[Dict]:
    results = []
    seen: Dict[str, int] = {}
    for i, line in enumerate(lines, 1):
        stripped = line.strip()
        if (
            len(stripped) > 20
            and not stripped.startswith("//")
            and not stripped.startswith("*")
            and not stripped.startswith("/*")
        ):
            if stripped in seen:
                results.append(
                    {
                        "line_number": i,
                        "issue_type": "duplicate_code",
                        "message": (
                            f"Duplicate code fragment. "
                            f"Same line found at line {seen[stripped]}."
                        ),
                    }
                )
            else:
                seen[stripped] = i
    return results
