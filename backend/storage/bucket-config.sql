-- Storage bucket configuration for grocery payment receipts
CREATE BUCKET IF NOT EXISTS grocery-receipts;

-- Configure bucket policies
CREATE POLICY "Public read access for grocery receipts" ON storage.objects
    FOR SELECT USING (bucket_id = 'grocery-receipts');

CREATE POLICY "Allow receipt uploads" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'grocery-receipts' 
        AND (auth.role() = 'anon' OR auth.role() = 'service_role')
    );

CREATE POLICY "Service role can delete receipts" ON storage.objects
    FOR DELETE USING (
        bucket_id = 'grocery-receipts' 
        AND auth.role() = 'service_role'
    );
