export type Role = "owner" | "organizer" | "family" | "volunteer";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  organizer: "Organizer",
  volunteer: "Volunteer",
  family: "Family",
};

export const ROLE_HELP: Record<Role, string> = {
  owner: "Full control, including the team.",
  organizer: "Can edit everything except the team.",
  volunteer: "Can see everything and help on the day: check in guests, mark vendors arrived, update tasks.",
  family: "Can see everything but cannot change anything.",
};

export const INVITE_ROLES: Role[] = ["organizer", "volunteer", "family"];