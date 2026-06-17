import os
import re
import ssl
import time
import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Constants
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_EXPIRY_SECONDS = 3600  # Cache feed for 1 hour by default

# In-memory cache
cache = {
    "data": None,
    "last_fetched": 0
}

def parse_release_notes():
    """Fetches and parses the BigQuery release notes Atom feed."""
    context = ssl._create_unverified_context()
    
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    req = urllib.request.Request(FEED_URL, headers=headers)
    
    with urllib.request.urlopen(req, context=context) as response:
        xml_data = response.read()
    
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    updates = []
    
    # Process entries
    for entry in root.findall('atom:entry', ns):
        # Date string from title (e.g. "June 16, 2026")
        date_str = entry.find('atom:title', ns).text or "Unknown Date"
        
        # Raw updated timestamp (e.g. "2026-06-16T00:00:00-07:00")
        updated_raw = entry.find('atom:updated', ns).text or ""
        
        # Entry ID
        entry_id = entry.find('atom:id', ns).text or ""
        
        # Link to the release note section
        link_el = entry.find('atom:link', ns)
        link_href = link_el.attrib.get('href') if link_el is not None else ""
        
        # Content HTML
        content_el = entry.find('atom:content', ns)
        content_html = content_el.text if content_el is not None else ""
        
        # Split HTML content by <h3> headers to get individual updates
        if content_html:
            # We split by <h3> but keep the header names
            # Re.split returns the matching groups in the list if the pattern has parentheses
            parts = re.split(r'<h3[^>]*>(.*?)</h3>', content_html, flags=re.IGNORECASE)
            
            # If no <h3> was found, re.split returns [content_html]
            if len(parts) == 1:
                # Whole entry is a single update
                updates.append({
                    "id": f"{entry_id}_0",
                    "date": date_str,
                    "updated_raw": updated_raw,
                    "type": "Update",
                    "body": content_html.strip(),
                    "link": link_href
                })
            else:
                # parts[0] is content before the first h3 (usually whitespace)
                # parts[1] is the first h3 text, parts[2] is the content after it
                # parts[3] is the second h3 text, parts[4] is the content after it, etc.
                update_index = 0
                for i in range(1, len(parts), 2):
                    update_type = parts[i].strip()
                    update_body = parts[i+1].strip() if i+1 < len(parts) else ""
                    
                    # Generate a unique ID for this sub-update
                    sub_id = f"{entry_id}_{update_index}"
                    update_index += 1
                    
                    updates.append({
                        "id": sub_id,
                        "date": date_str,
                        "updated_raw": updated_raw,
                        "type": update_type,
                        "body": update_body,
                        "link": link_href
                    })
        else:
            # Entry has no content
            updates.append({
                "id": f"{entry_id}_empty",
                "date": date_str,
                "updated_raw": updated_raw,
                "type": "General",
                "body": "<p>No detailed release notes content available.</p>",
                "link": link_href
            })
            
    return updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Serve from cache if available and not expired (unless force refresh)
    if not force_refresh and cache["data"] is not None and (current_time - cache["last_fetched"] < CACHE_EXPIRY_SECONDS):
        return jsonify({
            "status": "success",
            "source": "cache",
            "last_fetched": cache["last_fetched"],
            "data": cache["data"]
        })
        
    try:
        data = parse_release_notes()
        cache["data"] = data
        cache["last_fetched"] = current_time
        return jsonify({
            "status": "success",
            "source": "live",
            "last_fetched": current_time,
            "data": data
        })
    except Exception as e:
        # If live fetch fails, fall back to cache if available
        if cache["data"] is not None:
            return jsonify({
                "status": "partial_success",
                "source": "cache_fallback",
                "error": str(e),
                "last_fetched": cache["last_fetched"],
                "data": cache["data"]
            })
        
        return jsonify({
            "status": "error",
            "message": f"Failed to fetch release notes: {str(e)}"
        }), 500

if __name__ == '__main__':
    # Default Flask port is 5000
    app.run(host='0.0.0.0', port=5001, debug=True)
