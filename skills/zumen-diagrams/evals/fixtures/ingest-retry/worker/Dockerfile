FROM python:3.12-slim
COPY src/ /app/
RUN pip install redis requests
CMD ["python", "/app/deliver.py"]
