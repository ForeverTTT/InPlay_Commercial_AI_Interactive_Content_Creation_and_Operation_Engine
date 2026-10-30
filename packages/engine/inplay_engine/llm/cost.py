"""成本记录（Agent 架构方案第 8 节）。OpenRouter 在返回里给出每次调用的实际成本（美元）。"""
from dataclasses import dataclass, field


def usd_to_cents(usd: float | None, rate: float) -> int:
    """美元 → 人民币分。"""
    if not usd:
        return 0
    return max(1, round(usd * rate * 100))


@dataclass
class CostLedger:
    items: list[tuple[str, int, int, int, int]] = field(default_factory=list)

    def add(self, node: str, tokens_in: int, tokens_out: int, images: int, cents: int) -> None:
        self.items.append((node, tokens_in, tokens_out, images, cents))

    def total_cents(self) -> int:
        return sum(i[4] for i in self.items)
