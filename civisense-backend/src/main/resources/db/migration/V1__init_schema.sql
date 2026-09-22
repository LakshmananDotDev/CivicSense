-- V1__init_schema.sql

CREATE TABLE wards (
    id UUID PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    city VARCHAR(255) NOT NULL,
    population_density DOUBLE PRECISION,
    vulnerability_score DOUBLE PRECISION NOT NULL,
    school_count INTEGER,
    hospital_count INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE users (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL,
    ward_id UUID REFERENCES wards(id),
    full_name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE complaints (
    id UUID PRIMARY KEY,
    citizen_id UUID NOT NULL REFERENCES users(id),
    ward_id UUID NOT NULL REFERENCES wards(id),
    category VARCHAR(50) NOT NULL,
    description TEXT NOT NULL,
    photo_url VARCHAR(255),
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    status VARCHAR(50) NOT NULL,
    impact_score DOUBLE PRECISION,
    priority_label VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_complaint_ward ON complaints(ward_id);
CREATE INDEX idx_complaint_status ON complaints(status);

CREATE TABLE complaint_explanations (
    id UUID PRIMARY KEY,
    complaint_id UUID NOT NULL UNIQUE REFERENCES complaints(id),
    shap_features JSONB,
    llm_rationale TEXT,
    recommended_action TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE officer_actions (
    id UUID PRIMARY KEY,
    complaint_id UUID NOT NULL REFERENCES complaints(id),
    officer_id UUID NOT NULL REFERENCES users(id),
    action VARCHAR(50) NOT NULL,
    override_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE policy_documents (
    id UUID PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    ward_id UUID REFERENCES wards(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);
