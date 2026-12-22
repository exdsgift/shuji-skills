# Campus Platform

A written description of a university's teaching platform. There is no code; this page is the source.

## People

- Students follow courses, see their timetable and grades, and pay fees.
- Teachers publish course material and enter grades.
- Administrators manage courses, enrolments and billing.

## Applications

- The Web Portal (React) is used by all three kinds of people.
- The Mobile App (Kotlin and Swift) is used by students.
- The API Gateway (Envoy) receives every call from the two applications and routes it to a service.

## Services

All services are Java and sit behind the gateway. Each service owns its own store.

- Auth Service signs people in through the external Identity Provider (OpenID Connect) and keeps profiles in the
  Users Database (PostgreSQL).
- Course Service keeps courses and their material records in the Courses Database (PostgreSQL).
- Enrolment Service enrols students in courses. It asks Course Service whether a seat is free and reads and writes
  the Courses Database.
- Grading Service keeps grades in the Grades Database (PostgreSQL). Teachers write grades; students read them.
- Timetable Service builds a student's timetable from enrolments, asking Enrolment Service.
- Billing Service keeps invoices in the Billing Database (PostgreSQL) and charges fees through the external Payment
  Provider (HTTPS API).
- File Service keeps uploaded course material in the File Store (S3-compatible object storage).
- Search Service keeps the Search Index (OpenSearch) up to date from events and answers search queries.
- Report Service builds term reports for administrators, reading from Grades Database and Billing Database.
- Notification Service sends mail through the external Email Provider (SMTP relay).

## Events

The Event Bus (Kafka) carries events between services. Enrolment Service, Grading Service and Billing Service publish
events. Notification Service and Search Service consume them.

## External systems

- Identity Provider (the university's single sign-on)
- Payment Provider (card payments)
- Email Provider (outgoing mail)
