import ast
from typing import List, Dict


def analyze_python(content: str) -> List[Dict]:
    results = []

    try:
        tree = ast.parse(content)
    except SyntaxError as e:
        return [
            {
                "line_number": e.lineno or 1,
                "issue_type": "syntax_error",
                "message": f"Syntax error: {e.msg}",
            }
        ]

    lines = content.split("\n")

    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            start = node.lineno
            end = getattr(node, "end_lineno", start)
            length = end - start + 1

            if length > 50:
                results.append(
                    {
                        "line_number": start,
                        "issue_type": "long_function",
                        "message": (
                            f"Function '{node.name}' is {length} lines long. "
                            "Consider splitting it into smaller functions."
                        ),
                    }
                )

            complexity = _cyclomatic_complexity(node)
            if complexity > 10:
                results.append(
                    {
                        "line_number": start,
                        "issue_type": "high_complexity",
                        "message": (
                            f"Function '{node.name}' has cyclomatic complexity {complexity}. "
                            "Consider simplifying the control flow."
                        ),
                    }
                )

            depth = _max_nesting_depth(node)
            if depth > 4:
                results.append(
                    {
                        "line_number": start,
                        "issue_type": "deep_nesting",
                        "message": (
                            f"Function '{node.name}' has nesting depth {depth}. "
                            "Consider extracting deeply nested logic."
                        ),
                    }
                )

    results.extend(_check_duplicates(lines))
    return results


def _cyclomatic_complexity(node: ast.AST) -> int:
    complexity = 1
    for child in ast.walk(node):
        if isinstance(child, (ast.If, ast.For, ast.While, ast.ExceptHandler, ast.With, ast.Assert)):
            complexity += 1
        elif isinstance(child, ast.BoolOp):
            complexity += len(child.values) - 1
    return complexity


def _max_nesting_depth(node: ast.AST, current: int = 0) -> int:
    nesting_nodes = (ast.If, ast.For, ast.While, ast.With, ast.Try)
    max_depth = current
    for child in ast.iter_child_nodes(node):
        if isinstance(child, nesting_nodes):
            depth = _max_nesting_depth(child, current + 1)
        else:
            depth = _max_nesting_depth(child, current)
        max_depth = max(max_depth, depth)
    return max_depth


def _check_duplicates(lines: List[str]) -> List[Dict]:
    results = []
    seen: Dict[str, int] = {}
    for i, line in enumerate(lines, 1):
        stripped = line.strip()
        if (
            len(stripped) > 20
            and not stripped.startswith("#")
            and not stripped.startswith('"""')
            and not stripped.startswith("'''")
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
