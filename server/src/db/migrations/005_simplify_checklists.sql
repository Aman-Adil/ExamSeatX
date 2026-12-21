-- 005: Remove Fans Working, Ground Floor/Accessible, and Projector Covered checklist items
DELETE FROM room_audit_responses
WHERE checklist_item_id IN (
  SELECT id FROM audit_checklist_items
  WHERE item_key IN ('fans_working', 'wheelchair_accessible', 'projector_covered')
);

DELETE FROM audit_checklist_items
WHERE item_key IN ('fans_working', 'wheelchair_accessible', 'projector_covered');
