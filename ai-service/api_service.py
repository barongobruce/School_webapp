"""Authenticated FastAPI bridge for the SchoolWeb server."""

import hmac
import os
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from document_parser import extract_attachment

load_dotenv()

from app import (  # noqa: E402
    api_key,
    ask_ai_tutor,
    generate_flashcards,
    generate_lesson,
    generate_quiz,
    generate_study_plan,
    generate_teacher_lesson_plan,
)

app = FastAPI(title="AI Tutor Service", docs_url=None, redoc_url=None)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    # Tutor answers are often longer than the student's 2,000-character
    # question limit. Keep enough history for follow-up questions without
    # rejecting a valid assistant reply on the next turn.
    content: str = Field(min_length=1, max_length=12000)


class StudentProfile(BaseModel):
    name: str = Field(default="Student", max_length=100)
    grade: str = Field(default="N/A", max_length=50)
    age: int | str = "N/A"
    language: Literal["English", "Kiswahili", "Sheng"] = "English"
    learning_style: str = Field(default="General", max_length=50)
    favorite_subject: str = Field(default="General", max_length=80)
    weak_subject: str = Field(default="General", max_length=160)
    subject: str = Field(default="General", max_length=160)
    strand: str = Field(default="General", max_length=100)
    sub_strand: str = Field(default="General", max_length=100)
    learning_outcome: str = Field(default="General", max_length=200)


class ChatAttachment(BaseModel):
    filename: str = Field(min_length=1, max_length=150)
    media_type: Literal[
        "application/pdf",
        "text/plain",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ]
    content_base64: str = Field(min_length=1, max_length=14_000_000)


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    student: StudentProfile
    messages: list[ChatMessage] = Field(default_factory=list, max_length=12)
    attachment: ChatAttachment | None = None


class ToolRequest(BaseModel):
    topic: str = Field(min_length=1, max_length=160)
    student: StudentProfile
    difficulty: Literal["Easy", "Medium", "Hard"] = "Medium"
    stats: dict[str, int | float] = Field(default_factory=dict)


class LessonPlanRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=100)
    grade: str = Field(min_length=1, max_length=50)
    strand: str = Field(min_length=1, max_length=160)
    sub_strand: str = Field(min_length=1, max_length=160)
    lesson_date: str = Field(min_length=10, max_length=10)
    day_of_week: Literal["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    start_time: str | None = Field(default=None, pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    end_time: str | None = Field(default=None, pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    duration_minutes: int = Field(gt=0, le=480)
    language: Literal["English", "Kiswahili", "Sheng"] = "English"
    teacher_name: str = Field(default="Teacher", max_length=100)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/internal/chat")
def chat(payload: ChatRequest, authorization: str | None = Header(default=None)):
    expected = os.environ.get("AI_TUTOR_SERVICE_TOKEN", "")
    supplied = authorization.removeprefix("Bearer ") if authorization else ""
    if not expected or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")
    if not api_key:
        raise HTTPException(status_code=503, detail="AI provider is not configured")

    attachment_name = ""
    attachment_text = ""
    if payload.attachment:
        try:
            attachment_name, attachment_text = extract_attachment(
                payload.attachment.filename,
                payload.attachment.media_type,
                payload.attachment.content_base64,
            )
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        except Exception as error:
            raise HTTPException(status_code=400, detail="The attachment could not be read safely.") from error

    reply = ask_ai_tutor(
        question=payload.question.strip(),
        student=payload.student.model_dump(),
        messages=[message.model_dump() for message in payload.messages],
        attachment_text=attachment_text,
        attachment_name=attachment_name,
    )
    return {"reply": reply}


@app.post("/internal/tools/{kind}")
def learning_tool(
    kind: Literal["quiz", "lesson", "flashcards", "study-plan"],
    payload: ToolRequest,
    authorization: str | None = Header(default=None),
):
    expected = os.environ.get("AI_TUTOR_SERVICE_TOKEN", "")
    supplied = authorization.removeprefix("Bearer ") if authorization else ""
    if not expected or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")
    if not api_key:
        raise HTTPException(status_code=503, detail="AI provider is not configured")

    student = payload.student.model_dump()
    topic = payload.topic.strip()
    if kind == "quiz":
        result = generate_quiz(topic, student, payload.difficulty)
        if (
            not isinstance(result, list)
            or len(result) != 5
            or any(
                not isinstance(item, dict)
                or not isinstance(item.get("question"), str)
                or not isinstance(item.get("options"), list)
                or item.get("answer") not in item.get("options", [])
                for item in result
            )
        ):
            raise HTTPException(status_code=502, detail="Could not generate the quiz")
    elif kind == "lesson":
        result = generate_lesson(topic, student)
    elif kind == "flashcards":
        result = generate_flashcards(topic, student)
        if (
            not isinstance(result, list)
            or len(result) != 10
            or any(
                not isinstance(card, dict)
                or not isinstance(card.get("question"), str)
                or not isinstance(card.get("answer"), str)
                or "jumbled" in card.get("answer", "").lower()
                or "try generating" in card.get("answer", "").lower()
                for card in result
            )
        ):
            raise HTTPException(status_code=502, detail="Could not generate flashcards")
    else:
        student["weak_subject"] = topic
        result = generate_study_plan(student, payload.stats)

    if isinstance(result, str) and (
        result.startswith("AI Tutor is having trouble")
    ):
        raise HTTPException(status_code=502, detail="Could not generate learning material")
    if result is None or result == "":
        raise HTTPException(status_code=502, detail="Could not generate learning material")

    return {"result": result}


@app.post("/internal/lesson-plan")
def teacher_lesson_plan(
    payload: LessonPlanRequest,
    authorization: str | None = Header(default=None),
):
    expected = os.environ.get("AI_TUTOR_SERVICE_TOKEN", "")
    supplied = authorization.removeprefix("Bearer ") if authorization else ""
    if not expected or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")
    if not api_key:
        raise HTTPException(status_code=503, detail="AI provider is not configured")
    from datetime import date
    try:
        selected_date = date.fromisoformat(payload.lesson_date)
    except ValueError as error:
        raise HTTPException(status_code=422, detail="Invalid lesson date") from error
    if selected_date.strftime("%A").lower() != payload.day_of_week:
        raise HTTPException(status_code=422, detail="Lesson date and weekday do not match")
    if payload.start_time and payload.end_time:
        start = int(payload.start_time[:2]) * 60 + int(payload.start_time[3:])
        end = int(payload.end_time[:2]) * 60 + int(payload.end_time[3:])
        if end <= start or end - start != payload.duration_minutes:
            raise HTTPException(status_code=422, detail="Session times and duration do not match")
    elif payload.start_time or payload.end_time:
        raise HTTPException(status_code=422, detail="Provide both session times or neither")
    result = generate_teacher_lesson_plan(payload.model_dump())
    stages = result.get("lessonDevelopment") if isinstance(result, dict) else None
    introduction_minutes = result.get("introductionDurationMinutes") if isinstance(result, dict) else None
    conclusion_minutes = result.get("conclusionDurationMinutes") if isinstance(result, dict) else None
    if (
        not isinstance(stages, list)
        or not isinstance(introduction_minutes, int)
        or isinstance(introduction_minutes, bool)
        or not isinstance(conclusion_minutes, int)
        or isinstance(conclusion_minutes, bool)
        or any(
            not isinstance(stage, dict)
            or not isinstance(stage.get("durationMinutes"), int)
            or isinstance(stage.get("durationMinutes"), bool)
            or stage["durationMinutes"] < 1
            for stage in stages
        )
        or introduction_minutes < 1
        or conclusion_minutes < 1
        or introduction_minutes + conclusion_minutes + sum(stage["durationMinutes"] for stage in stages) != payload.duration_minutes
    ):
        raise HTTPException(status_code=502, detail="Could not generate a lesson plan matching the timetable duration")
    return {"result": result}
