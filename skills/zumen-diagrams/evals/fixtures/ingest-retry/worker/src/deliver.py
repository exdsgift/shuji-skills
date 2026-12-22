import json
import os
import time

import redis
import requests

MAX_ATTEMPTS = 5
BASE_DELAY_SECONDS = 2

queue = redis.Redis.from_url(os.environ["QUEUE_URL"])


def deliver(event):
    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            res = requests.post(os.environ["PARTNER_URL"], json=event, timeout=5)
            res.raise_for_status()
            return True
        except requests.RequestException:
            # wait 2, 4, 8, 16 seconds between attempts
            time.sleep(BASE_DELAY_SECONDS * 2 ** (attempt - 1))
    queue.lpush("events:dead", json.dumps(event))
    return False


while True:
    _, raw = queue.brpop("events")
    deliver(json.loads(raw))
