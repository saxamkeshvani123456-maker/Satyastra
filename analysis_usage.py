"""Count explicit provider SDK calls per execution context, including application retries."""
from contextvars import ContextVar

api_calls = ContextVar("api_calls", default=0)


def count_call():
    api_calls.set(api_calls.get() + 1)
